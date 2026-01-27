module.exports = {
  // Limit scanned files to your app source (avoid node_modules to prevent slow builds)
  content: [
    './index (2).html',
    './*.html',
    './src/**/*.css',
    './core/**/*.js',
    './ai/**/*.js',
    './ui/**/*.js',
    './data/**/*.js'
  ],
  theme: {
    extend: {},
  },
  plugins: [],
}
