// Reuse existing portrait assets and canonical Puzzle Bubble skill rules.
import {B_SKILLS} from '../../src/shared/bubble-rules.mjs';
const names={HOJA:'호자',NAHANSANG:'나한상',SUMAKSAE:'수막새',CHILJIDO_ELDER:'칠지도 장로',MURYEONG_KING:'무령왕',BANGASAYUSANG:'반가사유상',GWANGGAETO_KING:'광개토대왕'};
export const BUBBLE_CHARACTER_CARDS=Object.freeze(Object.keys(B_SKILLS).map(id=>Object.freeze({id,name:names[id],skill:B_SKILLS[id].name,description:B_SKILLS[id].short,color:B_SKILLS[id].color,portrait:'/art/images/core/portraits/'+id.toLowerCase()+'_01_neutral.webp'})));
