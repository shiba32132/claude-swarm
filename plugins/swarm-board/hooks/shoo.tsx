import type { ClientModule } from 'claude-code'

// The shoo icon: one small round mark; a left click asks the hooks module to clear the market's middle.
const Shoo: ClientModule = (_, surface) => {
  const { Box, Text } = surface.elements
  surface.onPointer(e => { if (e.type === 'up' && e.button === 'left') surface.post('shoo') })
  return (
    <Box borderStyle="round" borderDimColor>
      <Text dimColor>↔</Text>
    </Box>
  )
}
export default Shoo
