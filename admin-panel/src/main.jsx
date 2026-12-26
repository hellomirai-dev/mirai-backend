import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  FileText,
  Image as ImageIcon,
  LayoutDashboard,
  LogOut,
  Plus,
  Save,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import './styles.css';

const API = import.meta.env.VITE_API_URL || 'http://localhost:8788';
const navigation = [
  ['Overview', LayoutDashboard],
  ['Website Content', FileText],
  ['Media Library', ImageIcon],
];

async function api(path, options = {}) {
  const response = await fetch(`${API}${path}`, {
    ...options,
    credentials: 'include',
    headers: {
      ...(options.body === undefined ? {} : { 'Content-Type': 'application/json' }),
      ...(options.headers || {}),
    },
  });
  if (!response.ok) {
    const error = await response.json().catch(() => ({}));
    throw new Error(error.error || 'Request failed.');
  }
  return response.status === 204 ? null : response.json();
}

function Login({ onLogin }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function submit(event) {
    event.preventDefault();
    setError('');
    setLoading(true);
    try {
      const result = await api('/api/v1/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      await onLogin(result.admin);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="auth">
      <form onSubmit={submit} className="card auth-card">
        <div className="mark">M</div>
        <p className="eyebrow">MIRAI / INTERNAL</p>
        <h1>Admin sign in</h1>
        <p className="muted">Sign in with your authorized admin email and password.</p>
        <label>Email<input type="email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="username" required /></label>
        <label>Password<input type="password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="current-password" required /></label>
        {error && <p className="error" role="alert">{error}</p>}
        <button disabled={loading}>{loading ? 'Signing in…' : 'Sign in'}</button>
      </form>
    </main>
  );
}

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function setAtPath(source, path, value) {
  const next = clone(source);
  let target = next;
  for (const key of path.slice(0, -1)) target = target[key];
  target[path[path.length - 1]] = value;
  return next;
}

function slugify(value) {
  return String(value || 'item').toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'item';
}

function Field({ label, value, onChange, type = 'text', placeholder = '' }) {
  return (
    <label className="field">
      <span>{label}</span>
      <input type={type} value={value ?? ''} onChange={(event) => onChange(event.target.value)} placeholder={placeholder} />
    </label>
  );
}

function TextField({ label, value, onChange, rows = 3 }) {
  return (
    <label className="field">
      <span>{label}</span>
      <textarea rows={rows} value={value ?? ''} onChange={(event) => onChange(event.target.value)} />
    </label>
  );
}

function ContentEditor({ content, onSaved }) {
  const [draft, setDraft] = useState(content);
  const [section, setSection] = useState('Brand & contact');
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  useEffect(() => setDraft(content), [content]);

  const update = (path, value) => setDraft((current) => setAtPath(current, path, value));
  const updateItem = (collection, index, key, value) => {
    setDraft((current) => {
      const next = clone(current);
      next[collection][index][key] = value;
      return next;
    });
  };
  const removeItem = (collection, index) => {
    setDraft((current) => {
      const next = clone(current);
      next[collection].splice(index, 1);
      return next;
    });
  };

  async function save(event) {
    event.preventDefault();
    setSaving(true);
    setMessage('');
    setError('');
    try {
      const result = await api('/api/v1/admin/content', {
        method: 'PUT',
        body: JSON.stringify(draft),
      });
      onSaved(result.content);
      setMessage('Changes saved. The website will use them on its next load.');
    } catch (saveError) {
      setError(saveError.message);
    } finally {
      setSaving(false);
    }
  }

  function addService() {
    const index = draft.serviceCategories.length + 1;
    setDraft((current) => ({
      ...current,
      serviceCategories: [...current.serviceCategories, {
        id: `service-${index}`,
        code: String(index).padStart(2, '0'),
        letter: String.fromCharCode(64 + Math.min(index, 26)),
        title: 'New service category',
        headline: '',
        description: '',
        seoKeywords: [],
        layoutVariant: 'compact-grid',
        services: [],
      }],
    }));
  }

  function addClient() {
    setDraft((current) => ({
      ...current,
      clients: [...current.clients, { id: `client-${Date.now()}`, name: 'New client', logo: '', url: '' }],
    }));
  }

  function addProject() {
    const index = draft.projects.length + 1;
    const project = {
      id: `new-project-${Date.now()}`,
      index: String(index).padStart(2, '0'),
      title: 'New project',
      category: 'New project',
      serviceType: '',
      caption: '',
      image: '',
      alt: '',
      isPlaceholder: false,
    };
    setDraft((current) => ({ ...current, projects: [...current.projects, project] }));
  }

  return (
    <form className="cms-page" onSubmit={save}>
      <div className="page-heading">
        <div><p className="eyebrow">MIRAI / CMS</p><h1>Website Content</h1><p className="muted">Update the content used across the Mirai website.</p></div>
        <button className="action-button primary" disabled={saving}><Save size={16} />{saving ? 'Saving…' : 'Save changes'}</button>
      </div>
      {message && <p className="success" role="status">{message}</p>}
      {error && <p className="error" role="alert">{error}</p>}
      <div className="editor-tabs" role="tablist" aria-label="Content sections">
        {['Brand & contact', 'Services', 'Clients', 'Work'].map((name) => <button type="button" role="tab" aria-selected={section === name} className={section === name ? 'selected' : ''} key={name} onClick={() => setSection(name)}>{name}</button>)}
      </div>

      {section === 'Brand & contact' && <div className="editor-layout">
        <section className="card editor-panel"><h2>Brand</h2><div className="editor-fields">
          <Field label="Brand name" value={draft.siteConfig.brand.name} onChange={(value) => update(['siteConfig', 'brand', 'name'], value)} />
          <Field label="Legal name" value={draft.siteConfig.brand.legalName} onChange={(value) => update(['siteConfig', 'brand', 'legalName'], value)} />
          <Field label="Website URL" value={draft.siteConfig.siteUrl} onChange={(value) => update(['siteConfig', 'siteUrl'], value)} />
          <Field label="Social share image" value={draft.siteConfig.ogImage} onChange={(value) => update(['siteConfig', 'ogImage'], value)} />
          <TextField label="Homepage headline" value={draft.siteConfig.brand.heroHeadline} onChange={(value) => update(['siteConfig', 'brand', 'heroHeadline'], value)} />
          <TextField label="Homepage subheadline" value={draft.siteConfig.brand.heroSubheadline} onChange={(value) => update(['siteConfig', 'brand', 'heroSubheadline'], value)} />
          <TextField label="Search description" value={draft.siteConfig.brand.heroSeoStatement} onChange={(value) => update(['siteConfig', 'brand', 'heroSeoStatement'], value)} />
          <TextField label="Footer statement" value={draft.siteConfig.brand.footerStatement} onChange={(value) => update(['siteConfig', 'brand', 'footerStatement'], value)} />
        </div></section>
        <section className="card editor-panel"><h2>Contact & socials</h2><div className="editor-fields">
          <Field label="Contact email" type="email" value={draft.siteConfig.contact.email} onChange={(value) => update(['siteConfig', 'contact', 'email'], value)} />
          <Field label="Display phone" value={draft.siteConfig.contact.phoneDisplay} onChange={(value) => update(['siteConfig', 'contact', 'phoneDisplay'], value)} />
          <Field label="WhatsApp number" value={draft.siteConfig.contact.whatsapp.number} onChange={(value) => update(['siteConfig', 'contact', 'whatsapp', 'number'], value)} />
          <TextField label="WhatsApp greeting" value={draft.siteConfig.contact.whatsapp.message} onChange={(value) => update(['siteConfig', 'contact', 'whatsapp', 'message'], value)} rows={2} />
          {Object.entries(draft.siteConfig.socials).map(([key, value]) => <Field key={key} label={`${key[0].toUpperCase()}${key.slice(1)} URL`} value={value} onChange={(nextValue) => update(['siteConfig', 'socials', key], nextValue)} />)}
        </div></section>
      </div>}

      {section === 'Services' && <section className="editor-list">
        <div className="section-toolbar"><p className="muted">Edit service categories and their visible service lists.</p><button type="button" className="action-button" onClick={addService}><Plus size={16} />Add category</button></div>
        {draft.serviceCategories.map((category, index) => <article className="card editor-item" key={category.id || index}>
          <div className="item-heading"><h2>{category.title || 'Service category'}</h2><button type="button" className="icon-button danger" aria-label={`Remove ${category.title}`} onClick={() => removeItem('serviceCategories', index)}><Trash2 size={17} /></button></div>
          <div className="editor-fields">
            <Field label="Category title" value={category.title} onChange={(value) => updateItem('serviceCategories', index, 'title', value)} />
            <Field label="Headline" value={category.headline} onChange={(value) => updateItem('serviceCategories', index, 'headline', value)} />
            <TextField label="Description" value={category.description} onChange={(value) => updateItem('serviceCategories', index, 'description', value)} rows={2} />
            <TextField label="Services (one per line)" value={(category.services || []).join('\n')} onChange={(value) => updateItem('serviceCategories', index, 'services', value.split('\n').map((line) => line.trim()).filter(Boolean))} rows={5} />
          </div>
        </article>)}
      </section>}

      {section === 'Clients' && <section className="editor-list">
        <div className="section-toolbar"><p className="muted">Manage the verified client names and logo URLs shown on the site.</p><button type="button" className="action-button" onClick={addClient}><Plus size={16} />Add client</button></div>
        {draft.clients.map((client, index) => <article className="card editor-item" key={client.id || index}>
          <div className="item-heading"><h2>{client.name || 'Client'}</h2><button type="button" className="icon-button danger" aria-label={`Remove ${client.name}`} onClick={() => removeItem('clients', index)}><Trash2 size={17} /></button></div>
          <div className="editor-fields">
            <Field label="Client name" value={client.name} onChange={(value) => updateItem('clients', index, 'name', value)} />
            <Field label="Logo URL" value={client.logo} onChange={(value) => updateItem('clients', index, 'logo', value)} placeholder="Upload media and paste its URL" />
            <Field label="Website URL (optional)" value={client.url} onChange={(value) => updateItem('clients', index, 'url', value)} />
          </div>
        </article>)}
      </section>}

      {section === 'Work' && <section className="editor-list">
        <div className="section-toolbar"><p className="muted">Edit the portfolio cards used on the home and work pages.</p><button type="button" className="action-button" onClick={addProject}><Plus size={16} />Add work card</button></div>
        {draft.projects.map((project, index) => <article className="card editor-item" key={project.id || index}>
          <div className="item-heading"><h2>{project.title || 'Work card'}</h2><button type="button" className="icon-button danger" aria-label={`Remove ${project.title}`} onClick={() => removeItem('projects', index)}><Trash2 size={17} /></button></div>
          <div className="editor-fields">
            <Field label="Title" value={project.title} onChange={(value) => updateItem('projects', index, 'title', value)} />
            <Field label="Category label" value={project.category} onChange={(value) => updateItem('projects', index, 'category', value)} />
            <Field label="Service type" value={project.serviceType} onChange={(value) => updateItem('projects', index, 'serviceType', value)} />
            <TextField label="Caption" value={project.caption} onChange={(value) => updateItem('projects', index, 'caption', value)} rows={2} />
            <Field label="Image URL" value={project.image} onChange={(value) => updateItem('projects', index, 'image', value)} placeholder="Upload media and paste its URL" />
            <Field label="Image description" value={project.alt} onChange={(value) => updateItem('projects', index, 'alt', value)} />
          </div>
        </article>)}
      </section>}
      <div className="bottom-save"><button className="action-button primary" disabled={saving}><Save size={16} />{saving ? 'Saving…' : 'Save changes'}</button></div>
    </form>
  );
}

function MediaLibrary({ media, onChanged }) {
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  async function upload(event) {
    const files = Array.from(event.target.files || []);
    event.target.value = '';
    if (!files.length) return;
    setUploading(true);
    setError('');
    setMessage('');
    try {
      for (const file of files) {
        const response = await fetch(`${API}/api/v1/media`, {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': file.type, 'X-File-Name': encodeURIComponent(file.name) },
          body: file,
        });
        if (!response.ok) {
          const result = await response.json().catch(() => ({}));
          throw new Error(result.error || `Could not upload ${file.name}.`);
        }
      }
      const result = await api('/api/v1/media');
      onChanged(result.media);
      setMessage(`${files.length} file${files.length === 1 ? '' : 's'} uploaded.`);
    } catch (uploadError) {
      setError(uploadError.message);
    } finally {
      setUploading(false);
    }
  }

  async function remove(item) {
    if (!window.confirm(`Delete ${item.originalName}?`)) return;
    setError('');
    try {
      await api(`/api/v1/media/${item.id}`, { method: 'DELETE' });
      onChanged(media.filter((entry) => entry.id !== item.id));
    } catch (removeError) {
      setError(removeError.message);
    }
  }

  return (
    <section className="cms-page">
      <div className="page-heading">
        <div><p className="eyebrow">MIRAI / ASSETS</p><h1>Media Library</h1><p className="muted">Upload and reuse images and videos in website content.</p></div>
        <label className="action-button primary upload-button"><input type="file" accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm" multiple onChange={upload} disabled={uploading} /><ImageIcon size={16} />{uploading ? 'Uploading…' : 'Upload files'}</label>
      </div>
      <p className="media-hint">JPG, PNG, WebP, GIF, MP4, and WebM · 30 MB maximum per file</p>
      {message && <p className="success" role="status">{message}</p>}
      {error && <p className="error" role="alert">{error}</p>}
      {media.length === 0 ? <div className="card empty-state"><ImageIcon size={24} /><h2>No media uploaded yet</h2><p className="muted">Upload an image or video to start building your library.</p></div> : <div className="media-grid">
        {media.map((item) => <article className="card media-card" key={item.id}>
          <div className="media-preview">{item.mimeType.startsWith('image/') ? <img src={item.url} alt={item.originalName} /> : <video src={item.url} controls preload="metadata" />}</div>
          <div className="media-info"><strong title={item.originalName}>{item.originalName}</strong><span>{(item.size / (1024 * 1024)).toFixed(2)} MB</span><input aria-label={`URL for ${item.originalName}`} readOnly value={item.url} onFocus={(event) => event.target.select()} /></div>
          <button type="button" className="icon-button danger media-delete" aria-label={`Delete ${item.originalName}`} onClick={() => remove(item)}><Trash2 size={16} /></button>
        </article>)}
      </div>}
    </section>
  );
}

function Overview({ stats, content }) {
  const items = [
    ['Projects', stats?.projects ?? content?.projects.length ?? 0],
    ['Clients', stats?.clients ?? content?.clients.length ?? 0],
    ['Enquiries', stats?.enquiries ?? 0],
    ['Media assets', stats?.media ?? 0],
  ];
  return <section className="cms-page">
    <div className="page-heading"><div><p className="eyebrow">MIRAI / ADMIN</p><h1>Good to see you.</h1><p className="muted">Your website content and media are saved by the Mirai CMS.</p></div></div>
    <div className="stats">{items.map(([label, value]) => <div className="card stat" key={label}><span>{label}</span><strong>{value}</strong></div>)}</div>
    <div className="grid">
      <div className="card panel"><h2>Management modules</h2>{navigation.slice(1).map(([name, Icon]) => <div className="module" key={name}><Icon size={18} /><span>{name}</span><small>Connected</small></div>)}</div>
      <div className="card panel"><h2>Storage</h2><p className="muted">Content and media are stored in the backend data directory. Configure a persistent disk for hosted deployments.</p><div className="security"><ShieldCheck size={21} /><span>Session protected<br /><small>8 hour expiry · secure in production</small></span></div></div>
    </div>
  </section>;
}

function App() {
  const [admin, setAdmin] = useState(null);
  const [page, setPage] = useState('Overview');
  const [dashboard, setDashboard] = useState(null);
  const [content, setContent] = useState(null);
  const [media, setMedia] = useState([]);
  const [loadError, setLoadError] = useState('');

  async function loadWorkspace() {
    const [dashboardResult, contentResult, mediaResult] = await Promise.all([
      api('/api/v1/dashboard'),
      api('/api/v1/admin/content'),
      api('/api/v1/media'),
    ]);
    setDashboard(dashboardResult);
    setContent(contentResult.content);
    setMedia(mediaResult.media);
  }

  useEffect(() => {
    let active = true;
    api('/api/v1/auth/me').then(async (result) => {
      if (!active) return;
      setAdmin(result.admin);
      await loadWorkspace();
    }).catch(() => {});
    return () => { active = false; };
  }, []);

  async function finishLogin(account) {
    setAdmin(account);
    setLoadError('');
    try {
      await loadWorkspace();
    } catch (error) {
      setLoadError(error.message);
    }
  }

  async function logout() {
    try { await api('/api/v1/auth/logout', { method: 'POST' }); } catch { /* clear the local view either way */ }
    setAdmin(null);
    setDashboard(null);
    setContent(null);
    setMedia([]);
    setPage('Overview');
  }

  if (!admin) return <Login onLogin={finishLogin} />;
  return (
    <div className="shell">
      <aside>
        <div className="brand"><span className="mark small">M</span><span>mirai</span></div>
        <nav>{navigation.map(([name, Icon]) => <button type="button" className={page === name ? 'active' : ''} key={name} onClick={() => setPage(name)}><Icon size={17} />{name}</button>)}</nav>
        <div className="aside-bottom"><ShieldCheck size={17} />{admin.role}<button type="button" onClick={logout}><LogOut size={16} />Log out</button></div>
      </aside>
      <section className="content">
        <header className="app-header"><p className="eyebrow">MIRAI / ADMIN</p><div className="profile"><span>{admin.email}</span><b>{admin.role.replace('_', ' ')}</b></div></header>
        {loadError && <p className="error" role="alert">{loadError}</p>}
        {page === 'Overview' && <Overview stats={dashboard?.stats} content={content} />}
        {page === 'Website Content' && (content ? <ContentEditor content={content} onSaved={setContent} /> : <p className="muted">Loading website content…</p>)}
        {page === 'Media Library' && <MediaLibrary media={media} onChanged={setMedia} />}
      </section>
    </div>
  );
}

createRoot(document.getElementById('root')).render(<App />);
