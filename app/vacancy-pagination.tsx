type PaginationProps = {
  page: number;
  pageCount: number;
  first: number;
  last: number;
  total: number;
  onChange: (page: number) => void;
};

export default function VacancyPagination({page,pageCount,first,last,total,onChange}: PaginationProps) {
  const windowStart = Math.max(1,Math.min(page - 2,pageCount - 4));
  const pages = [...new Set([1,...Array.from({length:Math.min(pageCount,5)},(_,index)=>windowStart+index),pageCount])];
  return <nav className="vacancy-pagination" aria-label="Страницы вакансий">
    <span className="vacancy-page-range" role="status">{first}–{last} из {total}</span>
    <div className="vacancy-page-buttons">
      <button type="button" className="secondary small" disabled={page===1} onClick={()=>onChange(page-1)}>Назад</button>
      {pages.map((number,index)=><span className="vacancy-page-item" key={number}>
        {index>0 && number-pages[index-1]>1 && <span aria-hidden="true">…</span>}
        <button type="button" className={page===number?"pill selected":"pill"} aria-current={page===number?"page":undefined} aria-label={"Страница "+number} onClick={()=>onChange(number)}>{number}</button>
      </span>)}
      <button type="button" className="secondary small" disabled={page===pageCount} onClick={()=>onChange(page+1)}>Дальше</button>
    </div>
  </nav>;
}

