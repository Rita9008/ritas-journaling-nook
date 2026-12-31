import {parseMainOptions,plannedOptions} from "../catalog-options.js";
import {priceKey,pricingMatch,parsePending} from "../catalog-pricing.js";
import {currentOption} from "../inventory-core.js";
const assert=(v,m)=>{if(!v)throw Error(m)};
const parent={id:"001",style:"2026混合纸砖",spec:"2026混合纸砖：分装@30枚（无封面）、整本@90页"};
const sample={id:"001-S",parent:"001",style:"2026混合纸砖",pack:"分装",spec:"30枚(无封面）"};
const full={id:"001-B",parent:"001",style:"2026混合纸砖",pack:"整本",spec:"90枚"};
const opts=plannedOptions(parseMainOptions(parent.style,parent.spec,[sample,full]));
assert(currentOption(sample,[parent],[sample,full]),"001 formatting-only should match");
assert(!currentOption(full,[parent],[sample,full]),"枚 vs 页 must not match");
assert(pricingMatch(opts[0],opts,[sample,full]).exact,"formatting equality pricing");
assert(priceKey(sample)===priceKey(opts[0]),"pending key identity");
const dup={...sample,id:"001-D",spec:"30枚（无封面）"};
assert(!currentOption(sample,[parent],[sample,full,dup]),"duplicate semantic specs must not pass inventory");
assert(pricingMatch(opts[0],opts,[sample,full,dup]).ambiguous,"duplicate semantic specs must not pass pricing");
let rejected=false;try{parsePending(JSON.stringify([{...sample,changes:{purchaseRmb:20}},{...dup,changes:{purchaseRmb:25}}]))}catch{rejected=true}
assert(rejected,"duplicate normalized pending rejected");
console.log("001 formatting equivalence; distinct units; normalized duplicate SKU and pending refusal: PASS");
