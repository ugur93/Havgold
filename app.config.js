// files: the Docker image serves the web app from Havgold's own server. pages: GitHub Pages, under /Havgold, with no server at all.
const mode = process.env.HAVGOLD_WEB;
module.exports = ({ config }) => !mode ? config : { ...config, web: { ...config.web, output: 'single' }, ...(mode === 'pages' ? { experiments: { ...config.experiments, baseUrl: '/Havgold' } } : {}) };
