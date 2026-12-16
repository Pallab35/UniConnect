import { useEffect, useRef } from 'react';
import { ItemCard } from './ItemCard';
import { Comments } from '../ui/Comments';

export function ItemDetails({ item, me, open, reload, onClose }) {
  const ref = useRef(null);
  useEffect(() => {
    if (!ref.current.open) ref.current.showModal();
  }, []);

  return (
    <dialog ref={ref} className="lf-dialog" aria-label={item.title} onClose={onClose} onClick={(e) => e.target === ref.current && onClose()}>
      <button className="lf-close" onClick={onClose}>Close</button>
      <ItemCard item={item} open={open} reload={reload} detail />
      <Comments
        className="lf-comments" title="Comments" hint="Everyone can see these. Keep phone numbers and proof of ownership for the private message."
        url={`/lostfound/${item._id}/comments`} commentUrl="/lostfound/comments" me={me} open={open} onCount={reload}
      />
    </dialog>
  );
}
