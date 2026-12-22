import { invoke } from '@tauri-apps/api/core';
import { appendImageLines } from '@/lib/blocks/imageLines';
import { storeImageBlock } from '@/lib/capture/ingest';
import { lateShot, type LateShot } from '@/lib/capture/lateShot';
import {
  SHOW_OVERLAY_NOTICE_COMMAND,
  UPDATE_OVERLAY_SHOT_COMMAND,
  type OverlayAction,
  type OverlayNotice,
  type OverlayShotUpdate,
} from '@/lib/capture/overlayProtocol';
import type { BlockImage } from '@/lib/db/blockImages';
import {
  createBlock,
  deleteBlock,
  getBlockById,
  listBlocksByThread,
  moveBlock,
  togglePin,
  updateBlockAnnotation,
  updateBlockContent,
  updateBlockSource,
  type Block,
} from '@/lib/db/blocks';
import { t } from '@/lib/i18n';
import { addImagesFromPaths, imageErrorMessage, imageThumb } from '@/lib/images/blockImageIo';
import { useBlocksStore } from './blocksStore';
import { buildPreview, useCaptureStore } from './captureStore';
import { useThreadsStore } from './threadsStore';
import { buildCaptureUndo, useUndoStore } from './undoStore';

// P32 任务 10 (Ocean 2026-12-21 第 400 条起) — 截完图马上连按两下 ⌥：卡片先出来，图后到。
//
// While a screenshot's thumbnail is up the picture is on no disk at all, so there is nothing to do but
// wait for the file, up to a minute (images.rs). The card is up meanwhile and nothing else is held up.
// One record per screenshot, told apart by the moment of its chord; the steps are lib/capture/lateShot.ts,
// what each means in the library is here:
//   · the picture comes, the card is up (or was closed with nothing written) → a picture block, as always
//   · the words were finished first → they are a block at once, and the picture goes onto that block
//   · neither → nothing is left behind.
// ⚠️ The card writes nothing itself while it waits (it says what happened, `late-shot`): the picture can
// land in the same half second as the Enter, and two writers would make two blocks of one capture.

type CardAction = Extract<OverlayAction, { kind: 'late-shot' }>;

interface PendingShot {
  atMs: number;
  state: LateShot;
  /** Its card is on screen. */
  cardUp: boolean;
  /** Where it goes, as the card has it now. */
  threadId: string;
  pinned: boolean;
  /** What was written on the card, once the card has closed. */
  words: string;
  /** The block it became: the words', or the picture's. */
  blockId: string | null;
  /** The app or page the user was in at the double-tap. */
  source: Promise<string | null>;
  /** What happens to one screenshot happens in order — storing a picture takes half a second, and the
   *  card can say something in the middle of it. */
  queue: Promise<void>;
}

const KEPT = 8;
const shots = new Map<number, PendingShot>();

const notice = (msg: string): void => {
  const payload: OverlayNotice = { kind: 'late-shot', msg };
  void invoke(SHOW_OVERLAY_NOTICE_COMMAND, { payload }).catch((e) =>
    console.error('[late-shot] notice failed', e, msg),
  );
};

const tellCard = (payload: OverlayShotUpdate): void => {
  void invoke(UPDATE_OVERLAY_SHOT_COMMAND, { payload }).catch((e) =>
    console.warn('[late-shot] update_overlay_shot failed', e),
  );
};

/** On the card where the picture would be; over the screen when the card is gone. */
const say = (s: PendingShot, msg: string): void =>
  s.cardUp ? tellCard({ atMs: s.atMs, problem: msg }) : notice(msg);

/** Why the screenshot cannot be read, in words. */
export const shotProblem = (e: unknown): string => {
  const msg = e instanceof Error ? e.message : String(e);
  return msg === 'denied'
    ? t('Spool 无法读取桌面上的截图——请在「系统设置」→「隐私与安全性」→「文件和文件夹」中为 Spool 开启「桌面文件夹」')
    : t('捕捉失败：{msg}', { msg });
};

const inOrder = (s: PendingShot, step: () => Promise<void>): void => {
  s.queue = s.queue.then(step).catch((e: unknown) => {
    console.error('[late-shot]', e);
    say(s, t('捕捉失败：{msg}', { msg: e instanceof Error ? e.message : String(e) }));
  });
};

/** What every capture does once it is in the library (useCapture.ts, for the ones that are there at once). */
const landed = (block: Block, images: BlockImage[], shown: string): void => {
  useBlocksStore.setState((s) => ({
    byThread: { ...s.byThread, [block.threadId]: [...(s.byThread[block.threadId] ?? []), block] },
    imagesByBlock: images.length > 0 ? { ...s.imagesByBlock, [block.id]: images } : s.imagesByBlock,
  }));
  useUndoStore
    .getState()
    .pushUndo(buildCaptureUndo({ blockId: block.id, threadId: block.threadId, content: shown }));
  useCaptureStore.getState().setFlash(block.threadId, block.id);
  useCaptureStore.getState().noteCapture(block.id);
  void useThreadsStore.getState().patch(block.threadId, {});
};

const sizeOf = (image: BlockImage): string =>
  t('一张图片（{w}×{h}）', { w: image.width, h: image.height });

const storePicture = async (s: PendingShot, path: string): Promise<void> => {
  let stored: Awaited<ReturnType<typeof storeImageBlock>>;
  try {
    stored = await storeImageBlock(s.threadId, { kind: 'paths', paths: [path] }, await s.source, s.pinned);
  } catch (e) {
    say(s, imageErrorMessage(e));
    return;
  }
  const { block, images } = stored;
  const image = images[0]!;
  s.blockId = block.id;
  landed(block, images, sizeOf(image));
  if (!s.cardUp) return;
  tellCard({
    atMs: s.atMs,
    stored: {
      blockId: block.id,
      preview: buildPreview(sizeOf(image)),
      fullContent: block.content,
      source: block.source,
      image: { thumb: await imageThumb(image.id).catch(() => null), count: 1, captionFor: image.id },
    },
  });
};

/** The words were finished first. */
const addToWords = async (s: PendingShot, blockId: string, path: string): Promise<void> => {
  if (!(await getBlockById(blockId))) return; // deleted meanwhile: the picture was part of it
  const { added, errors } = await addImagesFromPaths(blockId, [path]);
  if (added.length === 0) {
    say(s, imageErrorMessage(errors[0] ?? 'unsupported'));
    return;
  }
  const block = await getBlockById(blockId);
  if (!block) return;
  const ids = added.map((i) => i.id);
  if (block.content === s.words && block.annotation === null) {
    // Untouched since: the block a picture captured with this note always makes. The note first — a
    // stop between the two writes leaves the words twice, never nowhere.
    await updateBlockAnnotation(blockId, s.words);
    await updateBlockContent(blockId, appendImageLines('', ids));
  } else {
    await updateBlockContent(blockId, appendImageLines(block.content, ids));
  }
  const source = await s.source;
  if (source && block.source === null) await updateBlockSource(blockId, source);
  await useBlocksStore.getState().load(block.threadId);
};

const pictureCame = async (s: PendingShot, path: string): Promise<void> => {
  const from = s.state;
  const { next, then } = lateShot(from, { type: 'picture' });
  s.state = next;
  if (then === 'show-in-card') await storePicture(s, path);
  if (then === 'add-to-block' && from.step === 'saved') await addToWords(s, from.blockId, path);
};

const pictureMissing = async (s: PendingShot, msg: string): Promise<void> => {
  const { next, then } = lateShot(s.state, { type: 'timeout' });
  s.state = next;
  if (then === 'say-missing') say(s, msg);
};

/** A screenshot whose picture is not here yet. ⚠️ After its card has been asked for: what comes of the
 *  picture is told to that card. */
export const expectPicture = (args: {
  atMs: number;
  threadId: string;
  /** false = the card could not be shown; the picture is stored all the same. */
  cardUp: boolean;
  source: Promise<string | null>;
  /** The file, or null when a minute went by. */
  picture: Promise<string | null>;
}): void => {
  const s: PendingShot = {
    atMs: args.atMs,
    state: { step: 'waiting' },
    cardUp: args.cardUp,
    threadId: args.threadId,
    pinned: false,
    words: '',
    blockId: null,
    source: args.source,
    queue: Promise.resolve(),
  };
  shots.delete(s.atMs);
  shots.set(s.atMs, s);
  // Only for what a card can still say; a screenshot already dropped from here finishes all the same.
  while (shots.size > KEPT) shots.delete(shots.keys().next().value as number);
  void args.picture.then(
    (path) => inOrder(s, () => (path ? pictureCame(s, path) : pictureMissing(s, t('这张图没等到')))),
    (e: unknown) => inOrder(s, () => pictureMissing(s, shotProblem(e))),
  );
};

/** Another double-tap on a screenshot that is still being waited for. true = nothing more to do. */
export const sameShotAgain = (atMs: number): boolean => {
  const s = shots.get(atMs);
  if (!s || s.state.step === 'done') return false;
  if (s.state.step === 'saved') {
    notice(t('图还在存，到了自动补上'));
    return true;
  }
  if (s.cardUp) return true;
  // Its card was closed with nothing written: this double-tap puts a new one up and takes over.
  s.state = lateShot(s.state, { type: 'discard' }).next;
  return false;
};

/** The card changed something, or closed, after the picture had gone in. */
const bringInLine = async (s: PendingShot, blockId: string): Promise<void> => {
  const block = await getBlockById(blockId);
  if (!block) return;
  if (s.pinned !== block.pinned) await togglePin(blockId);
  if (s.words && s.words !== block.annotation) await updateBlockAnnotation(blockId, s.words);
  if (s.threadId !== block.threadId) {
    // The other project's highest number is taken, so the block gets the one after it (moveBlock).
    const top = Math.max(0, ...(await listBlocksByThread(s.threadId)).map((b) => b.seq ?? 0));
    await moveBlock(blockId, s.threadId, top || 1, block.createdAt);
    const undo = useUndoStore.getState();
    const entry = undo.entries.find((e) => e.kind === 'capture' && e.payload.blockId === blockId);
    undo.invalidateForBlock(blockId);
    if (entry?.kind === 'capture') {
      undo.pushUndo(buildCaptureUndo({ ...entry.payload, threadId: s.threadId }));
    }
    await useBlocksStore.getState().load(block.threadId);
  }
  await useBlocksStore.getState().load(s.threadId);
};

const cardSaid = async (s: PendingShot, a: CardAction): Promise<void> => {
  if (a.event === 'discarded') {
    s.state = lateShot(s.state, { type: 'discard' }).next;
    const block = s.blockId ? await getBlockById(s.blockId) : null;
    if (!block) return;
    // The picture had gone in while the button was being pressed.
    await deleteBlock(block.id);
    useUndoStore.getState().invalidateForBlock(block.id);
    await useBlocksStore.getState().load(block.threadId);
    return;
  }
  s.threadId = a.threadId;
  s.pinned = a.pinned;
  if (a.event === 'closed') s.words = a.note.trim();
  if (s.blockId) {
    await bringInLine(s, s.blockId);
    return;
  }
  if (!s.words) return;
  // ⛔ No source yet: until the picture is here these are the user's own words, and that is what they stay
  // if it never comes.
  const block = await createBlock({
    threadId: s.threadId,
    kind: 'text',
    content: s.words,
    source: null,
    pinned: s.pinned,
  });
  s.blockId = block.id;
  s.state = lateShot(s.state, { type: 'save', blockId: block.id }).next;
  landed(block, [], s.words);
};

export const onLateShotAction = (a: CardAction): void => {
  const s = shots.get(a.atMs);
  if (!s) return;
  if (a.event !== 'changed') s.cardUp = false;
  inOrder(s, () => cardSaid(s, a));
};
