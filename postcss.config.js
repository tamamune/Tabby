import autoprefixer from 'autoprefixer';
import tailwindcss from 'tailwindcss';

/**
 * Shadow DOM 内でホストページの html { font-size } に影響されないよう、
 * rem 単位を 16px 基準の px に変換する PostCSS プラグイン。
 */
const remToPxPlugin = () => ({
  postcssPlugin: 'tabby-rem-to-px',
  Declaration(decl) {
    if (decl.value && decl.value.includes('rem')) {
      decl.value = decl.value.replace(/(-?\d*\.?\d+)rem\b/g, (_, n) => `${parseFloat(n) * 16}px`);
    }
  },
});
remToPxPlugin.postcss = true;

export default {
  plugins: [tailwindcss(), autoprefixer(), remToPxPlugin()],
};
