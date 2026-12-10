// Builds a theme's scene into hooks/: node tools/build-scene.mjs [theme id, default cho-saigon]
// (the mod never runs this file). The kit is in tools/kit/, each theme in themes/<id>/; see docs/THEME-GUIDE.md.
import { writeScene } from './kit/scene.mjs'

const id = process.argv[2] ?? 'cho-saigon'
writeScene((await import(`../themes/${id}/index.mjs`)).default)
