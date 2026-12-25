// The Docker image serves the web app from Havgold's own server, so there it is built as plain files.
module.exports = ({ config }) => process.env.HAVGOLD_WEB === 'files' ? { ...config, web: { ...config.web, output: 'single' } } : config;
