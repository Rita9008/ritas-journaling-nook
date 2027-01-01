// Tracking is a local format hint only; no carrier requests or actual delivery telemetry.
export const carrierOptions=Object.freeze({
 "canada-post":"Canada Post",ups:"UPS",fedex:"FedEx",purolator:"Purolator",dhl:"DHL",uniuni:"UniUni",dragonfly:"Dragonfly",asl:"ASL","chit-chats":"Chit Chats",other:"其他 / 自定义"
});
export function normalizeTrackingNumber(value){
 const s=String(value??"").trim();if(!s||s.length>128||!/[a-z0-9]/i.test(s)||!/^[a-z0-9 _.-]+$/i.test(s))throw Error("请输入有效的运单号（英文字母、数字、空格或常见分隔符，最多 128 字符）。");
 return s.toUpperCase().replace(/\s+/g,"");
}
export function detectCarriers(value){
 let n;try{n=normalizeTrackingNumber(value).replace(/[-_.]/g,"")}catch{return []}
 if(/^1Z[A-Z0-9]{16}$/.test(n))return ["ups"];
 if(/^(?:UUS|URB|UR)[A-Z0-9]{5,}$/.test(n))return ["uniuni"];
 if(/^(?:DRNFLY|LPKEN)[A-Z0-9]{3,}$/.test(n))return ["dragonfly"];
 if(/^[A-Z]{2}\d{9}[A-Z]{2}$/.test(n))return ["canada-post","dhl","other"];
 if(/^\d{16}$/.test(n))return ["canada-post","fedex","purolator","dhl","asl","other"];
 if(/^\d{10}$/.test(n))return ["fedex","purolator","dhl","ups","asl","chit-chats","other"];
 if(/^[A-Z0-9]{10}$/.test(n)&&/[A-Z]/.test(n)&&/\d/.test(n))return ["chit-chats","dhl","other"];
 if(/^\d{11,15}$/.test(n))return ["fedex","purolator","dhl","ups","asl","other"];
 if(/^\d{17,34}$/.test(n))return ["fedex","purolator","dhl","ups","asl","other"];
 return [];
}
export function safeTrackingUrl(value){
 let u;try{u=new URL(String(value??"").trim())}catch{throw Error("请输入完整的 HTTPS 运单查询网址。")}
 const host=u.hostname.toLowerCase().replace(/\.$/,"");
 // Require an ordinary public-looking DNS hostname; never fetch this link.
 if(u.protocol!=="https:"||u.username||u.password||u.port&&u.port!=="443"||u.href.length>2048||!host.includes(".")||host.includes(":")||/^\d+(?:\.\d+)*$/.test(host)||!host.split(".").every(p=>/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/.test(p))||/(?:^|\.)(?:localhost|local|internal|lan|home|test|invalid|example|onion)$/.test(host))throw Error("仅接受无账号密码的 HTTPS 公共网址；不接受本地、内部或 IP 地址。");
 return u.href;
}
export function trackingInfo(value,carrier,customUrl=""){
 const number=normalizeTrackingNumber(value);if(!Object.hasOwn(carrierOptions,carrier))throw Error("请选择承运商。");
 const n=encodeURIComponent(number);
 let url,pasteRequired=false;
 switch(carrier){
 case "canada-post":url="https://www.canadapost-postescanada.ca/track-reperage/en/search";pasteRequired=true;break;
 case "ups":url="https://www.ups.com/track?loc=en_CA&tracknum="+n;break;
 case "fedex":url="https://www.fedex.com/apps/fedextrack/?action=track&tracknumbers="+n+"&cntry_code=ca";break;
 case "purolator":url="https://www.purolator.com/en/shipping/tracker?pin="+n;break;
 case "dhl":url="https://www.dhl.com/ca-en/home/tracking.html?submit=1&tracking-id="+n;break;
 case "uniuni":url="https://www.uniuni.com/tracking/?no="+n;break;
 case "dragonfly":url="https://dragonflyshipping.ca/en/track-your-package/";pasteRequired=true;break;
 case "chit-chats":if(/^[A-Z0-9]{10}$/.test(number)){url="https://chitchats.com/tracking/"+number.toLowerCase()}else{url="https://chitchats.com/tracking";pasteRequired=true}break;
 case "asl":url="https://asldistribution.com/tracking/";pasteRequired=true;break;
 case "other":url=safeTrackingUrl(customUrl);pasteRequired=true;break;
 }
 return {number,carrier,url,pasteRequired};
}
