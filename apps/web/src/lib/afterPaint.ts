/**
 * Runs `work` after the browser has drawn the frame that follows the current task. The first frame
 * callback runs before that frame is drawn, so the second one marks the draw as done. Use it to
 * keep heavy follow-up work, such as recomputing counts, out of the span a click is judged on.
 */
export const afterPaint = (work: () => void): void => {
  requestAnimationFrame(() => requestAnimationFrame(work));
};
