import autoprefixer from 'autoprefixer'
import tailwindcss from 'tailwindcss'

// the site is drawn at 90% of its authored size: every px and rem length in the built CSS is scaled here
const SCALE = 0.9
const LENGTH = /(-?\d*\.?\d+)(px|rem)\b/g

function scaled(value) {
  // lengths inside url() are image data, not layout
  return value
    .split(/(url\([^)]*\))/)
    .map((part, i) =>
      i % 2
        ? part
        : part.replace(LENGTH, (match, n, unit) =>
            unit === 'px' && Math.abs(Number(n)) <= 1 ? match : `${Number((Number(n) * SCALE).toFixed(3))}${unit}`,
          ),
    )
    .join('')
}

const scaleLengths = () => ({
  postcssPlugin: 'scale-lengths',
  // one pass at the end, after Tailwind has written its utilities
  OnceExit(root) {
    root.walkDecls((decl) => {
      decl.value = scaled(decl.value)
    })
  },
})
scaleLengths.postcss = true

export default {
  plugins: [tailwindcss, autoprefixer, scaleLengths],
}
