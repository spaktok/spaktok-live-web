// IDs and shader branches are stable across live preview and recording.
export function portraitLightMode(id?:string):number {
  switch(id){
    case 'spk-window-key':return 1
    case 'spk-satin-light':return 2
    case 'spk-shadow-fill':return 3
    default:return 0
  }
}
