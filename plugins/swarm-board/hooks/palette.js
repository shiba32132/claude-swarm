export const DEF = {
  label: 'Cho Sai Gon',
  roles: { accent: '#c0462a', danger: '#c0302a', success: '#4e8a3a', warning: '#c08414', pro: '#7a4fa0' },
  light: { gray: { anchors: {
    'surface-0': '#efe3c8', 'surface-1': '#f5ebd6', 'surface-2': '#faf3e4',
    'text-primary': '#2a1c14', 'text-secondary': '#54402f', 'text-muted': '#6b5642' } } },
  dark: { gray: { anchors: {
    'surface-0': '#1d1826', 'surface-1': '#251f30', 'surface-2': '#2d2639', 'surface-3': '#352d42',
    'text-primary': '#f3ead8', 'text-secondary': '#d3c6b0', 'text-muted': '#ad9f8c' } } },
}
// milwaukee-lab: concrete greys and Milwaukee red. The text colors are cho-saigon's, which the scenes' characters
// are kept clear of (tools/kit/color.mjs).
export const MIL = {
  label: 'Milwaukee Lab',
  roles: { accent: '#c8001a', danger: '#b0001a', success: '#3f8a3a', warning: '#c08414', pro: '#5a5f6a' },
  light: { gray: { anchors: {
    'surface-0': '#e2e1de', 'surface-1': '#ebeae8', 'surface-2': '#f4f3f1',
    'text-primary': DEF.light.gray.anchors['text-primary'], 'text-secondary': '#4a4440', 'text-muted': '#686260' } } },
  dark: { gray: { anchors: {
    'surface-0': '#1c1c20', 'surface-1': '#232328', 'surface-2': '#2b2b31', 'surface-3': '#34343b',
    'text-primary': DEF.dark.gray.anchors['text-primary'], 'text-secondary': '#d0cbc4', 'text-muted': '#a8a29b' } } },
}
