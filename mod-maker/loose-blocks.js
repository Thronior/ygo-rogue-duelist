// Blocks the player left outside an Effect block. Only an Effect block (or a relic's Summon rule) is saved, so the block
// editor starts with one, says when a block is outside, and can put those blocks in one. Used by blocks-editor.js.

const EFFECT_TYPES = { card: "ygo_effect", relic: "ygo_relic_effect" };
const SAVED_TYPES = ["ygo_effect", "ygo_relic_effect", "ygo_relic_rule"];
const START_PLACE = 20;

const effectType = (kind) =>
  kind === "card" ? EFFECT_TYPES.card : EFFECT_TYPES.relic;
// The first block of every stack that would not be saved.
export const looseBlocks = (workspace) =>
  workspace
    .getTopBlocks(true)
    .filter((block) => !SAVED_TYPES.includes(block.type));
// An effect with nothing in it: the one a new card or relic starts with. A Summon rule always has its "when".
export const isEmptyEffect = (effect) =>
  !effect.when &&
  !Object.values(effect).some((part) => Array.isArray(part) && part.length);
// The workspace state to open: a card or relic without effects starts with an empty Effect block.
export function startingState(state, kind) {
  if (state.blocks.blocks.length) return state;
  const block = { type: effectType(kind), x: START_PLACE, y: START_PLACE };
  return { ...state, blocks: { ...state.blocks, blocks: [block] } };
}

// The end of the stack in a slot of an Effect block, where more blocks can follow.
function lastConnection(input) {
  let connection = input.connection;
  for (
    let block = connection.targetBlock();
    block;
    block = block.getNextBlock()
  )
    connection = block.nextConnection;
  return connection;
}
// Connects a stack to the first slot of the effect that takes it.
function putIn(checker, effect, block) {
  for (const input of effect.inputList) {
    if (!input.connection) continue;
    const end = lastConnection(input);
    if (
      end &&
      checker.canConnect(end, block.previousConnection, false) &&
      end.connect(block.previousConnection)
    )
      return true;
  }
  return false;
}
// Puts every loose stack in a new Effect block, in one undo step. A stack no slot takes (a die's range alone) stays.
export function wrapLooseBlocks(blockly, workspace, kind) {
  const loose = looseBlocks(workspace).filter(
    (block) => block.previousConnection,
  );
  if (!loose.length) return;
  blockly.Events.setGroup(true);
  try {
    const empty = workspace
        .getTopBlocks(true)
        .find(
          (block) =>
            block.type === effectType(kind) && !block.getChildren(false).length,
        ),
      place = loose[0].getRelativeToSurfaceXY(),
      effect =
        empty ||
        blockly.serialization.blocks.append(
          { type: effectType(kind), x: place.x, y: place.y },
          workspace,
          { recordUndo: true },
        );
    const checker = workspace.connectionChecker;
    const placed = loose.filter((block) => putIn(checker, effect, block));
    if (!placed.length && !empty) effect.dispose(false);
  } finally {
    blockly.Events.setGroup(false);
  }
}
