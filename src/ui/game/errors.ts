import type { AppendError } from '../../data/games';

/** Plain-words versions of the engine's refusals. */
export const MESSAGES: Partial<Record<AppendError | 'needsConfirm', string>> = {
  impossibleTotal: "That can't be scored with three darts",
  visitLocked: 'Submit or undo first',
  visitFull: 'Three darts already: submit',
  nothingToSubmit: 'Enter a dart first',
  nothingToUndo: 'Nothing to undo',
  visitInProgress: 'Finish the dart-by-dart visit first',
  impossibleDartsUsed: "That finish can't be done in those darts",
  gameOver: 'The match is over',
  needsGameShotAnswer: 'A total equal to the score left needs a game shot answer',
  needsDartsUsed: 'Say how many darts the finish used',
  needsDartsAtDouble: 'Say how many darts were thrown at a double',
  invalidDartsAtDouble: "That number of darts at a double doesn't fit this visit",
  notPlayedHere: 'This remote match is played on another device',
  notStarted: 'That visit could not be found',
};
