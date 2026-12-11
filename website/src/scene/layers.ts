/** GDS layers shown on this site, bottom to top, and their display colours. */
export const LAYER_ORDER = ['nwell', 'activ', 'gatpoly', 'cont', 'metal1', 'via1', 'metal2', 'via2', 'metal3', 'via3', 'metal4'] as const
export const LAYER_NAMES: Record<string, string> = {
  nwell: 'N-well', activ: 'Active', gatpoly: 'Gate poly', cont: 'Contact', metal1: 'Metal1', via1: 'Via1',
  metal2: 'Metal2', via2: 'Via2', metal3: 'Metal3', via3: 'Via3', metal4: 'Metal4',
}
export const LAYER_COLORS: Record<string, string> = {
  nwell: '#2a1f55', activ: '#1b6a78', gatpoly: '#7f47d9', cont: '#9fb0c4', metal1: '#1f9fc0', via1: '#d7e3ef',
  metal2: '#2fd9f5', via2: '#eef4fa', metal3: '#8d63ff', via3: '#ffffff', metal4: '#c4ccd8',
}
