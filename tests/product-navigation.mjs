// Test shared product-to-product navigation without changing any catalog data.
import fs from "node:fs";
const source=fs.readFileSync(new URL("../customer-product-ui.js",import.meta.url),"utf8");
const window={},document={addEventListener(){},createElement(){return {}},head:{append(){}}};
new Function("window","document","location",source)(window,document,{origin:"https://shop.example"});
const {productNavigation,gridProductIds,bindProductNavigation}=window.RitaCustomerPresentation;
const assert=(x,m)=>{if(!x)throw Error(m)};
const products=[{id:"001"},{id:"002"},{id:"018"},{id:"019"}],grid={querySelectorAll:()=>["019","018","019","002"].map(id=>({getAttribute:()=>id}))};
const order=gridProductIds(grid),middle=productNavigation("018",order,products,"en");
assert(order.join(",")==="019,018,002"&&middle.prev==="019"&&middle.next==="002"&&middle.total===3&&middle.index===1,"visible sorted filtered order");
const first=productNavigation("019",order,products,"zh"),last=productNavigation("002",order,products,"en");
assert(!first.prev&&first.next==="018"&&!last.next&&last.prev==="018","nonwrapping boundaries");
assert(first.html.includes("上一件商品")&&middle.html.includes("Previous product"),"localized distinct product labels");
assert(!productNavigation("002",["002"],products).next&&!productNavigation("002",["002"],products).prev,"single filtered result");
assert(productNavigation("001",order,products).next==="002","direct link outside filter falls back to full product order");
const buttons={prev:{focus(){}},next:{focus(){}}},root={querySelector:s=>s.includes(".rjn-product-nav")?null:s.includes('"prev"')?buttons.prev:buttons.next};const chosen=[];
bindProductNavigation(root,middle,id=>chosen.push(id));buttons.next.onclick();buttons.prev.onclick();
assert(chosen.join(",")==="002,019","navigation moves between actual products, no image indexes");
console.log("PASS product navigation follows filtered order, nonwrapping boundaries, bilingual actions, duplicate removal, and click target.");
