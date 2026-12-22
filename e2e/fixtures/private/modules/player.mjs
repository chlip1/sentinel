// e2e fixture module: a music player in the header; "talking" messages are recorded for the tests.
import text from '../../locales/index.mjs';

export default function setup(ctx) {
  let player = { playing: true, ...text.player };
  const talking = [];
  return {
    name: 'player',
    hello: () => ({ player }),
    onMessage(msg) {
      if (msg.type === 'player') {
        player = { ...player, playing: msg.action === 'play' ? true : msg.action === 'pause' ? false : player.playing };
        ctx.broadcast({ type: 'player', data: player });
        return true;
      }
      if (msg.type === 'talking') {
        talking.push(!!msg.on);
        return true;
      }
      return false;
    },
    routes(req, res, { path, send }) {
      if (path !== '/api/test/talking') return false;
      send(200, talking);
      return true;
    },
  };
}
