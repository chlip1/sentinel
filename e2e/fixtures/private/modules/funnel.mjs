// e2e fixture module: a static sales funnel shown in the "alpha" project.
import text from '../../locales/index.mjs';

export default function setup() {
  const funnel = {
    firms: 40,
    contacted: 24,
    replied: 6,
    interested: 2,
    clients: 1,
    contactedLast7: 5,
    stages: text.funnel.stages,
    hot: text.funnel.hot,
  };
  return {
    name: 'funnel',
    hello: () => ({ funnel }),
    tools: [
      {
        name: 'funnel',
        description: text.funnel.tool,
        method: 'GET',
        path: '/api/funnel',
        input: { stage: 'string?' },
      },
    ],
    routes(req, res, { path, send }) {
      if (path !== '/api/funnel') return false;
      send(200, funnel);
      return true;
    },
  };
}
