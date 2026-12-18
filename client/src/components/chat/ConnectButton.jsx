import { api } from '../../utils/api';
import { useChats } from './socket';
import './chat.css';

export function ConnectButton({ userId }) {
  const [chats, load] = useChats();
  if (!chats) return null;
  const c = chats.find((x) => x.user._id === userId);
  const act = async (path, method = 'POST') => {
    try { await api(path, method); } catch (x) { window.alert(x.message); }
    load();
  };
  const message = () => {
    sessionStorage.chat = c._id;
    window.dispatchEvent(new Event('open-chat'));
  };

  return (
    <div className="ch-connect">
      {!c && <button className="primary" onClick={() => act('/chat/request/' + userId)}>Connect to chat</button>}
      {c?.status === 'accepted' && <button className="primary" onClick={message}>Message</button>}
      {c?.status === 'pending' && !c.incoming && <button onClick={() => act('/chat/' + c._id, 'DELETE')}>Cancel request</button>}
      {c?.status === 'pending' && c.incoming && (
        <>
          <button className="primary" onClick={() => act(`/chat/${c._id}/accept`)}>Accept request</button>
          <button onClick={() => act('/chat/' + c._id, 'DELETE')}>Decline</button>
        </>
      )}
    </div>
  );
}
