// Canonical volleyball stage and base physics values.
export const VB_STAGES=[
    {id:'std',name:'기본',desc:'7점 먼저 내면 승리',target:7,br:50,g:1500,speed:1,net:300},
    {id:'big',name:'큰 공',desc:'크고 천천히 떨어지는 공 · 저학년에게 좋아요',target:7,br:68,g:1050,speed:.85,net:280},
    {id:'fast',name:'빠른 공',desc:'공이 빠르게 오가요',target:7,br:46,g:1900,speed:1.2,net:300},
    {id:'net',name:'높은 네트',desc:'네트가 높아 강타가 어려워요',target:7,br:50,g:1500,speed:1,net:400},
    {id:'long',name:'11점 승부',desc:'11점 먼저 내면 승리',target:11,br:50,g:1500,speed:1,net:300},
  ];
export const VB_PR=84,VB_SPEED=640,VB_JUMP=1180,VB_PG=2350;
