import type { ClientModule } from 'claude-code'

type Props = { theme: string; cols: number; themes: { id: string; label: string }[] }

// The ▾ theme picker over the shoo icon. Rows, top down: the open list (a row per theme), the ▾, then the round shoo icon
// (3 rows; gone on theme none). A left click on a theme picks it, on the ▾ opens or closes the list, on the icon shoos:
// each asks the hooks module, which answers the picker's next props. A label is cut to the gutter's `cols`.
// Local state: whether the list is open.
const Shoo: ClientModule<Props, boolean> = (p, surface) => {
  const { Box, Text } = surface.elements
  const list = surface.state ? p.themes : []
  surface.onPointer(e => {
    if (e.type !== 'up' || e.button !== 'left') return
    const t = list[e.y]
    if (t) {
      surface.post({ theme: t.id })
      surface.setState(false)
    } else if (e.y === list.length) surface.setState(!surface.state)
    else if (p.theme !== 'none') surface.post('shoo')
  })
  return (
    <Box flexDirection="column" alignItems="flex-start">
      {list.map(t => <Text key={t.id} dimColor={t.id !== p.theme}>{t.id === p.theme ? '●' : '○'} {t.label.slice(0, p.cols - 2)}</Text>)}
      <Box paddingLeft={1}><Text dimColor>{surface.state ? '▴' : '▾'}</Text></Box>
      {p.theme === 'none' ? null : (
        <Box borderStyle="round" borderDimColor>
          <Text dimColor>↔</Text>
        </Box>
      )}
    </Box>
  )
}
export default Shoo
