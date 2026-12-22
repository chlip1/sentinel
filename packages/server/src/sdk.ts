/**
 * The stable entry for scripts in the private folder (e.g. `bin/<command>` run by `sentinel <command>`):
 * `import(join(process.env.SENTINEL_ROOT, 'dist/server/sdk.js'))`.
 */
export { config, DATA, PRIVATE, ROOT } from './config';
export { platform } from './platform';
export { load, save, newId } from './store/json-store';
