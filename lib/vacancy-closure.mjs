const closeText = /^(?:(?:эта )?вакансия\s+(?:закрыта|(?:находится )?в архиве|перенесена в архив|больше не актуальна)|(?:набор|при[её]м откликов)\s+(?:по (?:этой )?вакансии\s+)?(?:закрыт|заверш[её]н|окончен)|мы (?:больше )?не принимаем отклики на эту вакансию)[.!]?$/i;

export function hasClosedNotice(html,stripHtml) {
  const clean=html.replace(/<(script|style|template)\b[^>]*>[\s\S]*?<\/\1>/gi," ");
  const title=stripHtml(clean.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i)?.[1]??"");
  if(closeText.test(title) || /(?:[|—–·:]|\s-\s)\s*(?:архив(?: вакансии)?|вакансия закрыта)\s*$/i.test(title)) return true;
  return [...clean.matchAll(/<(h[1-3]|p|strong)\b[^>]*>([\s\S]*?)<\/\1>/gi)]
    .some(([,_,text])=>closeText.test(stripHtml(text)));
}

