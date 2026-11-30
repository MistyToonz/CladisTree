import type { Configuration } from 'webpack';
import { rules } from './webpack.rules';
import { plugins } from './webpack.plugins';

rules.push({
  test: /\.css$/,
  use: [{ loader: 'style-loader' }, { loader: 'css-loader' }],
});

// AJOUTE CE BLOC POUR LES IMAGES :
rules.push({
  // Images, et vidéos pour les animations de marque (src/assets/animations).
  test: /\.(png|jpe?g|gif|svg|webp|webm|mp4)$/i,
  type: 'asset/resource',
});

export const rendererConfig: Configuration = {
  module: {
    rules,
  },
  plugins,
  resolve: {
    extensions: ['.js', '.ts', '.jsx', '.tsx', '.css'],
    fallback: {
      "stream": false,
      "buffer": false
    }
  },
};