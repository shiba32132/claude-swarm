// milwaukee-lab's two floor plans. The app's mod API cannot tell whether the desktop sidebar is open, so each is its
// own theme: EVEN (milwaukee-lab) for a closed sidebar, the side columns equally wide around a centred hall; SIDEBAR
// (milwaukee-lab-sidebar) leaves the left 97 units to the open sidebar, pushing the left rooms' contents right.
// Walls: left = the left column's right edge (and the hall's left), drop = the drop test room's right edge,
// ma = manual | auto, hr = the hall's right edge. dx moves each room's contents from where they are drawn (SIDEBAR's
// places); the agent room (x 330-480) and the hall's snack nook (x 395-480) are the same in both, for hooks/register.tsx.
export const SIDEBAR = { left: 165, drop: 165, ma: 250, hr: 395, dx: { drop: 0, left: 0, manual: 0, auto: 0, hall: 0, right: 0 } }
export const EVEN = { left: 110, drop: 150, ma: 240, hr: 370, dx: { drop: -55, left: -76, manual: -12, auto: -5, hall: -40, right: -12 } }
export let L = EVEN
export const useLayout = layout => { L = layout }
