// Small offline QR Model 2 encoder, Version 3-L (29 x 29, 53 ASCII bytes).
// QR payload is the exact SKU only. SVG retains a four-module quiet zone and
// vector edges for thermal and sheet printing. No network calls or tracking.
const SIZE=29,DATA_WORDS=55,ECC_WORDS=15;
function gfMultiply(a,b){let z=0;while(b){if(b&1)z^=a;b>>=1;a<<=1;if(a&0x100)a^=0x11d;}return z;}
function rsGenerator(n){let p=[1],root=1;for(let i=0;i<n;i++){let q=Array(p.length+1).fill(0);for(let j=0;j<p.length;j++){q[j]^=p[j];q[j+1]^=gfMultiply(p[j],root);}p=q;root=gfMultiply(root,2);}return p;}
function dataCodewords(text){if(typeof text!=="string"||!text||!/^[\x21-\x7e]{1,53}$/.test(text))throw Error("SKU 二维码须为 1–53 个 ASCII 字符");
 const bits=[];const append=(n,k)=>{for(let j=k-1;j>=0;j--)bits.push((n>>>j)&1);};append(4,4);append(text.length,8);for(const ch of text)append(ch.charCodeAt(0),8);append(0,Math.min(4,DATA_WORDS*8-bits.length));while(bits.length%8)bits.push(0);
 const data=[];for(let i=0;i<bits.length;i+=8)data.push(bits.slice(i,i+8).reduce((n,b)=>(n<<1)|b,0));
 for(let pad=0;data.length<DATA_WORDS;pad++)data.push(pad%2?0x11:0xec);
 const polynomial=rsGenerator(ECC_WORDS),rem=[...data,...Array(ECC_WORDS).fill(0)];for(let i=0;i<data.length;i++){const lead=rem[i];for(let j=0;j<polynomial.length;j++)rem[i+j]^=gfMultiply(polynomial[j],lead);}
 return [...data,...rem.slice(DATA_WORDS)];
}
function maskBit(mask,x,y){switch(mask){case 0:return (x+y)%2===0;case 1:return y%2===0;case 2:return x%3===0;case 3:return (x+y)%3===0;case 4:return (Math.floor(y/2)+Math.floor(x/3))%2===0;case 5:return (x*y)%2+(x*y)%3===0;case 6:return ((x*y)%2+(x*y)%3)%2===0;default:return ((x+y)%2+(x*y)%3)%2===0;}}
function formatWord(mask){let data=8|mask,rem=data;for(let i=0;i<10;i++)rem=(rem<<1)^((rem>>>9)*0x537);return ((data<<10)|rem)^0x5412;}
function matrix(words,mask){const m=Array.from({length:SIZE},()=>Array(SIZE).fill(null));
 const set=(x,y,d)=>{if(x>=0&&x<SIZE&&y>=0&&y<SIZE)m[y][x]=+!!d;};
 for(let i=0;i<SIZE;i++){set(6,i,i%2===0);set(i,6,i%2===0);}
 function finder(x,y){for(let dy=-4;dy<=4;dy++)for(let dx=-4;dx<=4;dx++){const d=Math.max(Math.abs(dx),Math.abs(dy));set(x+dx,y+dy,d!==2&&d!==4);}}
 finder(3,3);finder(SIZE-4,3);finder(3,SIZE-4);
 for(let dy=-2;dy<=2;dy++)for(let dx=-2;dx<=2;dx++)set(22+dx,22+dy,Math.max(Math.abs(dx),Math.abs(dy))!==1);
 const fmt=formatWord(mask),bit=i=>(fmt>>>i)&1;
 for(let i=0;i<=5;i++)set(8,i,bit(i));set(8,7,bit(6));set(8,8,bit(7));set(7,8,bit(8));for(let i=9;i<15;i++)set(14-i,8,bit(i));
 for(let i=0;i<8;i++)set(SIZE-1-i,8,bit(i));for(let i=8;i<15;i++)set(8,SIZE-15+i,bit(i));set(8,SIZE-8,1);
 let n=0;for(let right=SIZE-1;right>=1;right-=2){if(right===6)right=5;for(let i=0;i<SIZE;i++){const y=((right+1)&2)===0?SIZE-1-i:i;for(let j=0;j<2;j++){const x=right-j;if(m[y][x]!==null)continue;const b=n<words.length*8?(words[n>>>3]>>>(7-(n&7)))&1:0;m[y][x]=b^+maskBit(mask,x,y);n++;}}}
 if(n!==567)throw Error("QR matrix data mismatch");return m;
}
function penalty(m){let score=0,dark=0;for(let y=0;y<SIZE;y++)for(let x=0;x<SIZE;x++){dark+=m[y][x];if(y&&x&&m[y][x]===m[y-1][x]&&m[y][x]===m[y][x-1]&&m[y][x]===m[y-1][x-1])score+=3;}
 for(let axis=0;axis<2;axis++)for(let i=0;i<SIZE;i++){let line=[];for(let j=0;j<SIZE;j++)line.push(axis?m[j][i]:m[i][j]);let run=1;for(let j=1;j<SIZE;j++){if(line[j]===line[j-1])run++;else{if(run>=5)score+=run-2;run=1;}}if(run>=5)score+=run-2;
 const s="0000"+line.join("")+"0000";for(let j=0;j<=s.length-11;j++)if(s.slice(j,j+11)==="00001011101"||s.slice(j,j+11)==="10111010000")score+=40;}
 return score+Math.floor(Math.abs(dark*20-SIZE*SIZE*10)/(SIZE*SIZE))*10;
}
export function skuQrMatrix(text){const words=dataCodewords(text);let best=null,bestScore=Infinity;for(let i=0;i<8;i++){const m=matrix(words,i),p=penalty(m);if(p<bestScore){best=m;bestScore=p;}}return best;}
export function skuQrSvg(text){const m=skuQrMatrix(text),paths=[];for(let y=0;y<SIZE;y++)for(let x=0;x<SIZE;x++)if(m[y][x])paths.push("M"+(x+4)+" "+(y+4)+"h1v1h-1z");
 return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 37 37" shape-rendering="crispEdges" role="img" aria-label="SKU二维码"><rect width="37" height="37" fill="white"/><path d="'+paths.join("")+'" fill="black"/></svg>';
}
