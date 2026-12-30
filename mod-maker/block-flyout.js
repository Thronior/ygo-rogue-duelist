// The block editor's list of blocks (Blockly's flyout), drawn in parts. Drawing one block measures all its texts and
// menus, so a category of 118 blocks froze the page (Farn Magi on Discord, Dec 28). Here a category or a search draws a
// few blocks at once and the others as they come near the visible part of the list. Dragging, searching and the
// keyboard work on the drawn blocks as in Blockly.

// Blocks and labels drawn at a time.
const PART_SIZE = 4;
// More are drawn when fewer than this many screens of blocks are left below the visible ones.
const SCREENS_AHEAD = 0.5;
let flyoutClass = null;

// Blockly's vertical flyout, drawing in parts: pass it to inject() as plugins.flyoutsVerticalToolbox. The class is made
// on first use, when Blockly has loaded.
export function partsFlyout(blockly) {
  flyoutClass ??= class extends blockly.VerticalFlyout {
    waiting = [];
    nextFrame = 0;

    show(contents) {
      super.show(contents);
      this.drawWhenNear();
    }
    init(targetWorkspace) {
      super.init(targetWorkspace);
      this.getWorkspace().addChangeListener((event) => {
        if (event.type === blockly.Events.VIEWPORT_CHANGE) this.drawWhenNear();
      });
    }
    clearOldBlocks() {
      this.waiting = [];
      super.clearOldBlocks();
    }
    dispose() {
      cancelAnimationFrame(this.nextFrame);
      this.waiting = [];
      super.dispose();
    }
    // Blockly builds a category's blocks here, all at once: only the first part, the rest wait.
    createFlyoutInfo(items) {
      this.waiting = items.slice(PART_SIZE);
      return super.createFlyoutInfo(items.slice(0, PART_SIZE));
    }
    // Draws one part per frame while the end of the drawn blocks is near the visible part.
    drawWhenNear() {
      if (!this.waiting.length || this.nextFrame) return;
      this.nextFrame = requestAnimationFrame(() => {
        this.nextFrame = 0;
        if (!this.isVisible() || !this.nearEnd()) return;
        this.drawPart();
        this.drawWhenNear();
      });
    }
    nearEnd() {
      const metrics = this.getWorkspace().getMetricsManager(),
        view = metrics.getViewMetrics(),
        content = metrics.getContentMetrics();
      const left = content.top + content.height - (view.top + view.height);
      return left < view.height * SCREENS_AHEAD;
    }
    // The same steps as Blockly's show(), for more blocks under the ones already there. The list is not something to undo.
    drawPart() {
      const part = this.waiting.splice(0, PART_SIZE),
        workspace = this.getWorkspace(),
        recordUndo = blockly.Events.getRecordUndo();
      workspace.setResizesEnabled(false);
      blockly.Events.setRecordUndo(false);
      try {
        // The separator keeps the gap between the last block drawn and the first new one.
        const added = super.createFlyoutInfo([{ kind: "sep" }, ...part]);
        blockly.renderManagement.triggerQueuedRenders(workspace);
        this.setContents([...this.getContents(), ...added]);
        this.reflow();
        this.updateAriaContext();
      } finally {
        blockly.Events.setRecordUndo(recordUndo);
        workspace.setResizesEnabled(true);
      }
    }
  };
  return flyoutClass;
}
