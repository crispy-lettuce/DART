import { createRemoteApi } from './client';

export * from './client';
export * from './session';
export { undoTarget } from './vet';

/** The app's connection to the remote-play functions. */
export const remoteApi = createRemoteApi();
