import {uiText} from './i18n.js';
import {PDFDocument,PageSizes,StandardFonts,rgb} from 'pdf-lib';
import html2canvas from 'html2canvas';
import {renderConversation} from './render.js';

export async function waitForImages(container) {
  await Promise.all(Array.from(container.querySelectorAll('img')).map(async image=>{
    try {await image.decode();}catch{throw new Error(uiText('imageRenderFailed'));}
  }));
  await document.fonts.ready;
}
function pageEnds(holder,height) {
  const top=holder.getBoundingClientRect().top,lines=[];
  const walker=document.createTreeWalker(holder,NodeFilter.SHOW_TEXT);
  let text;
  while((text=walker.nextNode())) {
    if(!text.textContent.trim()||text.parentElement.closest('svg,.katex'))continue;
    const range=document.createRange();range.selectNodeContents(text);
    for(const rect of range.getClientRects())if(rect.height)lines.push({top:rect.top-top,bottom:rect.bottom-top});
  }
  for(const element of holder.querySelectorAll('img,svg,.katex,tr,h1,h2,h3')) {
    const rect=element.getBoundingClientRect();if(rect.height<height)lines.push({top:rect.top-top,bottom:rect.bottom-top});
  }
  const ends=[];let offset=0;
  while(offset<holder.scrollHeight) {
    let end=Math.min(offset+height,holder.scrollHeight);
    // Move a cut above any crossed line/image; large blocks may span pages.
    for(let iteration=0;iteration<20;iteration++) {
      const crossed=lines.filter(line=>line.top<end&&line.bottom>end&&line.top>offset+height*.5);
      if(!crossed.length)break;
      const next=Math.min(...crossed.map(line=>line.top))-2;
      if(next>=end)break;end=next;
    }
    ends.push({offset,height:end-offset});offset=end;
    if(ends.length>300)throw new Error(uiText('pdfTooLong'));
  }
  return ends;
}
export async function pdfDocument(conversation,options={}) {
  const holder=document.createElement('div');holder.className='document pdf-export';
  holder.style.cssText='position:absolute;left:-10000px;top:0;box-sizing:border-box;width:794px;max-width:none;padding:0 24px;background:white;';
  document.body.append(holder);
  const style=document.createElement('style');style.textContent='.pdf-export img{max-height:900px;object-fit:contain}.pdf-export pre{overflow:visible}.pdf-export .katex-display{overflow:visible}';document.head.append(style);
  try {
    await renderConversation(holder,conversation,options);await waitForImages(holder);
    const pdf=await PDFDocument.create();pdf.setTitle(conversation.title);pdf.setCreator(uiText('appName'));
    const font=await pdf.embedFont(StandardFonts.Helvetica),[pageWidth,pageHeight]=PageSizes.A4;
    const margin=32,contentWidth=pageWidth-2*margin,scale=contentWidth/794;
    const slices=pageEnds(holder,Math.floor((pageHeight-2*margin-18)/scale));
    for(const [index,slice] of slices.entries()) {
      options.onPdfProgress?.(index+1,slices.length);
      const canvas=await html2canvas(holder,{y:slice.offset,height:Math.ceil(slice.height),width:794,scale:1.5,backgroundColor:'#ffffff',logging:false,useCORS:false,allowTaint:false});
      const image=await pdf.embedJpg(canvas.toDataURL('image/jpeg',.94));
      const page=pdf.addPage(PageSizes.A4),height=slice.height*scale;
      page.drawImage(image,{x:margin,y:pageHeight-margin-height,width:contentWidth,height});
      page.drawText(`${index+1} / ${slices.length}`,{x:pageWidth-70,y:18,size:9,font,color:rgb(.4,.45,.5)});
      canvas.width=0;canvas.height=0;
    }
    // Preserve editable text alongside the visual pages inside the PDF itself.
    const {buildMarkdown}=await import('./markdown.js');
    await pdf.attach(new TextEncoder().encode(buildMarkdown(conversation,options)),'conversation.md',{mimeType:'text/markdown',description:'Conversation source'});
    return new Blob([await pdf.save()],{type:'application/pdf'});
  }finally{holder.remove();style.remove();}
}
