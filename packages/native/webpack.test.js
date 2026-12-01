const path = require('path');
const glob = require('glob');
const { DefinePlugin } = require('webpack');
const { version } = require('./package.json');
const { externalsPresets, externals, resolve } = require('./webpack.node');

module.exports = {
  mode: 'development',
  entry: glob.sync(path.join(__dirname, 'tests/*.test.js')),
  output: {
    path: path.resolve(__dirname, 'dist'),
    filename: 'test.native.js',
  },
  target: 'node',
  externalsPresets,
  externals,
  resolve,
  devtool: 'source-map',
  plugins: [
    new DefinePlugin({
      __VERSION__: JSON.stringify(version),
      __PLATFORM__: JSON.stringify('test'),
    }),
  ],
};
