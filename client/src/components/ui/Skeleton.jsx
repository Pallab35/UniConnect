// Placeholder shapes shown while data loads.
export const Sk = ({ w = '100%', h = 12, r = 8, style }) => (
  <span className="sk" aria-hidden="true" style={{ width: w, height: h, borderRadius: r, ...style }} />
);

const Busy = ({ children, className }) => (
  <div className={className} role="status" aria-busy="true" aria-label="Loading">{children}</div>
);

const times = (n, f) => Array.from({ length: n }, (_, i) => f(i));

const Lines = ({ widths = ['100%', '70%'] }) => (
  <div className="sk-lines">{widths.map((w, i) => <Sk key={i} w={w} />)}</div>
);

const Person = ({ size = 44 }) => (
  <div className="head">
    <Sk w={size} h={size} r="50%" />
    <Lines widths={[130, 90]} />
  </div>
);

const PostCard = () => (
  <div className="card">
    <Person />
    <div style={{ margin: '14px 0' }}><Lines widths={['95%', '60%']} /></div>
    <div className="actions">{times(3, (i) => <Sk key={i} w={52} h={26} r={999} />)}</div>
  </div>
);

export const SkPosts = ({ n = 3 }) => <Busy>{times(n, (i) => <PostCard key={i} />)}</Busy>;

export const SkProfile = () => (
  <Busy>
    <div className="card pcard">
      <Sk h={140} r={0} />
      <div className="pbody">
        <span className="ring"><Sk w={112} h={112} r="50%" /></span>
        <div style={{ marginTop: 14 }}><Lines widths={[180, 120, '80%', 240]} /></div>
      </div>
    </div>
    <PostCard />
    <PostCard />
  </Busy>
);

export const SkAbout = () => (
  <Busy className="card">
    <Lines widths={[70, '80%', '60%', '70%', '45%']} />
  </Busy>
);

export const SkEvents = ({ n = 3 }) => (
  <Busy>
    {times(n, (i) => (
      <div className="card" key={i}>
        <div className="evrow">
          <Sk w={56} h={56} r={14} />
          <div className="sk-grow"><Lines widths={['60%', '40%', '90%']} /></div>
        </div>
        <div className="actions" style={{ marginTop: 14 }}>
          <Sk w={96} h={34} r={999} />
          <Sk w={116} h={34} r={999} />
        </div>
      </div>
    ))}
  </Busy>
);

export const SkEventPage = () => (
  <Busy>
    <div className="card">
      <Sk h={180} r={16} style={{ marginBottom: 14 }} />
      <Lines widths={['55%', '40%', '90%', '30%']} />
    </div>
    <div className="card"><Lines widths={[140, '50%', '70%']} /></div>
  </Busy>
);

export const SkRows = ({ n = 4 }) => (
  <Busy>
    {times(n, (i) => (
      <div className="card" key={i}><Person size={32} /></div>
    ))}
  </Busy>
);

export const SkList = ({ n = 3, size = 28 }) => (
  <Busy className="sk-list">{times(n, (i) => <Person key={i} size={size} />)}</Busy>
);

export const SkApp = () => (
  <Busy>
    <header className="top">
      <div className="topin">
        <Sk w={140} h={28} />
        <div className="tabs" style={{ alignItems: 'center', gap: 32 }}>
          {times(3, (i) => <Sk key={i} w={28} h={28} />)}
        </div>
        <div className="menu"><Sk w={40} h={40} r="50%" /></div>
      </div>
    </header>
    <div className="grid">
      <aside className="left"><Sk h={60} r={999} /></aside>
      <main><SkPosts /></main>
    </div>
  </Busy>
);
