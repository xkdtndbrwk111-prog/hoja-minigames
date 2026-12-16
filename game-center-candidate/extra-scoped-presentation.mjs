// Extra game adapter selection is candidate-only. No new URL, grant,
// policy quote, or registration authority is introduced here.
import {adapterFor} from '../multiplayer/classroom-probe/adapters.mjs';
const specs=Object.freeze({stairs:'stairs',shop:'bakery',dance:'dance'});
export function extraScopedPresentation(gameId){
 if(!Object.hasOwn(specs,gameId))throw Error('EXTRA_PRESENTATION_UNAVAILABLE');
 const adapter=adapterFor(specs[gameId]);if(adapter.cards)throw Error('EXTRA_PICKER_UNEXPECTED');
 return {adapter,requiresChoice:false};
}
