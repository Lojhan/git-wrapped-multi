import paper from './paper.css';

export function createView(root, initialLogin) {
  root.innerHTML = `<style>${paper}
    :host{font:15px/1.4 system-ui,sans-serif;color:#242424;color-scheme:light}
    dialog{width:min(32rem,calc(100% - 1.5rem));max-height:90vh;max-height:90dvh;margin:auto;padding:0;border:0;background:transparent;overflow:auto}
    dialog::backdrop{background:#050505f5}
    form{padding:clamp(1rem,4vw,1.75rem)}
    h2{font-size:clamp(1.65rem,5vw,2.3rem);letter-spacing:-.05em;line-height:1.08}
    .folio{margin-bottom:1rem}
    h2,p{margin:0 0 .65rem}
    p,small{color:#505050}
    small{display:block;margin:.35rem 0 .7rem}
    fieldset{min-width:0;margin:0;padding:0;border:0}
    label{display:grid;gap:.25rem;margin:.55rem 0;font-weight:600}
    button:disabled{opacity:.6;cursor:default}
    article{border-block-start:1px solid #bbb;margin:.75rem 0;padding-top:.25rem}
    footer,header{display:flex;align-items:center;gap:.45rem;flex-wrap:wrap}
    footer{justify-content:flex-end;margin-top:.7rem}
    [role=status]:not(:empty){margin-top:.65rem;overflow-wrap:anywhere}
    section{position:fixed;inset:0;z-index:2147483647;display:flex;flex-direction:column;background:#080808}
    [hidden]{display:none!important}
    header{padding:.4rem .6rem;background:linear-gradient(#fafafa,#ddd);color:#222}
    header strong{flex:1;min-width:0;overflow-wrap:anywhere}header span{color:#555;font-size:.7rem;font-weight:700;letter-spacing:.1em}
    main{flex:1;min-height:0}
    iframe{display:block;border:0;width:100%;height:100%}
  </style>
  <dialog aria-labelledby="title"><form class="sheet"><div class="folio"><i class="mark" aria-hidden="true"></i>Multi Wrapped / Editor</div><h2 id="title">Combine your profiles</h2>
    <p>Add your accounts. The first GitHub account supplies the cover and languages. Stars are GitHub-only.</p>
    <fieldset aria-label="Accounts"><label>GitHub usernames<textarea rows="2" spellcheck="false" autocapitalize="off" aria-describedby="hint"></textarea></label>
      <small id="hint">Separate usernames with commas or spaces, primary first.</small>
      <p>For each GitLab.com account, open its calendar and paste the fresh JSON object (from <code>{</code> to <code>}</code>).</p>
      <div id="rows"></div><button type="button" id="add">Add GitLab account</button>
    </fieldset>
    <small>This is a local preview. Shared links are not combined.</small>
    <div role="status" aria-live="polite"></div>
    <footer><button type="button" id="cancel">Close editor</button><button type="submit">Open combined Wrapped</button></footer>
  </form></dialog>
  <section hidden aria-label="Combined Wrapped"><header><span>LOCAL MIX</span><strong>Combined Wrapped</strong>
    <button type="button" id="edit">Edit accounts</button><button type="button" id="close">Close</button>
  </header><main></main></section>`;
  const get = selector => root.querySelector(selector);
  const github = get('textarea'), rows = get('#rows'), addGitlab = get('#add');
  github.value = initialLogin ?? '';
  function addRow() {
    const row = root.ownerDocument.createElement('article');
    row.innerHTML = `<label>GitLab username<input data-login autocomplete="off" spellcheck="false"></label>
      <button type="button" data-open>Open calendar</button>
      <label>Calendar JSON<textarea rows="2" data-counts spellcheck="false"></textarea></label>
      <button type="button" data-remove>Remove account</button>`;
    row.querySelector('[data-remove]').onclick = () => {
      row.remove();
      addGitlab.focus();
    };
    rows.append(row);
    return row;
  }
  addGitlab.onclick = () => addRow().querySelector('[data-login]').focus();
  return {
    dialog: get('dialog'), form: get('form'), fields: get('fieldset'), github, rows,
    addGitlab, status: get('[role=status]'), apply: get('[type=submit]'), cancel: get('#cancel'),
    viewer: get('section'), frameSlot: get('main'), caption: get('strong'),
    edit: get('#edit'), close: get('#close'), addRow,
  };
}
