// Folders for long lists (Easterling on Discord, Dec 10: "a way to organize cards under a profile or a folder system, just
// to sort it out and doesnt get clogged when u have like 20+ cards"; the user: "fair will do"). An item's folder is its
// "folder" text (new cards in cards/cards.json, new relics in relics.json); the game ignores it. The Cards page
// (card-studio.js) and lists with folders:true (form.js) group their rows under collapsible folder heads.
// Imported by card-studio.js, form.js and schemas.js.
import { el, markChanged } from './form.js';
import { icon } from './icons.js';

// Folders the maker closed, as '<scope>:<name>' keys. localStorage 'mm-folders-shut' is the Maker's saved view state
// (keep the name); only the last 200 are kept.
const shut = new Set(JSON.parse(localStorage.getItem('mm-folders-shut') || '[]'));
const remember = () => localStorage.setItem('mm-folders-shut', JSON.stringify([...shut].slice(-200)));
// An item's folder name, '' when it has none.
export const folderOf = item => (typeof item?.folder === 'string' ? item.folder.trim() : '');
// The folder names of these items, sorted (no "" in the list).
export const folderNames = items =>
  [...new Set(items.map(folderOf).filter(Boolean))].sort((a, b) => a.localeCompare(b));

// Rows grouped by folder: the rows with no folder first, then one folder head per name. rows: [[item, element]].
// scope keeps open/shut per list; onRename(old, name) renames a folder; onAdd(name) adds an item into it.
export function groupRows(rows, { scope, onRename, onAdd, addLabel = 'Add here' }) {
  const names = folderNames(rows.map(r => r[0]));
  if (!names.length) return rows.map(r => r[1]);
  const loose = rows.filter(r => !folderOf(r[0])).map(r => r[1]);
  return [
    ...loose,
    ...names.map(name => {
      const inside = rows.filter(r => folderOf(r[0]) === name).map(r => r[1]),
        key = `${scope}:${name}`;
      const box = el('details', { class: 'folder' });
      box.open = !shut.has(key);
      box.ontoggle = () => {
        if (box.open) shut.delete(key);
        else shut.add(key);
        remember();
      };
      const rename = el('button', {
        type: 'button',
        class: 'icon-button',
        title: 'Rename this folder',
        text: '✎',
        onclick: e => {
          e.preventDefault();
          e.stopPropagation();
          const input = el('input', { type: 'text', value: name, 'aria-label': 'Folder name' });
          const done = () => {
            const v = input.value.trim();
            if (v && v !== name) onRename(name, v);
            else title.replaceChildren(text);
          };
          input.onkeydown = k => {
            if (k.key === 'Enter') {
              k.preventDefault();
              done();
            }
            if (k.key === 'Escape') title.replaceChildren(text);
          };
          input.onblur = done;
          input.onclick = k => k.preventDefault();
          title.replaceChildren(input);
          input.focus();
          input.select();
        }
      });
      const text = el('span', { text: name }),
        title = el('span', { class: 'folder-name' }, text);
      box.append(
        el('summary', {}, icon('folder'), title, el('span', { class: 'count', text: String(inside.length) }), rename),
        el(
          'div',
          { class: 'folder-rows' },
          ...inside,
          onAdd
            ? el(
                'button',
                { type: 'button', class: 'add folder-add', onclick: () => onAdd(name) },
                icon('plus'),
                el('span', { text: addLabel })
              )
            : null
        )
      );
      return box;
    })
  ];
}
// Hides folder heads whose rows a search hid all of.
export function syncFolders(root) {
  for (const f of root.querySelectorAll('details.folder'))
    f.hidden = ![...f.querySelectorAll('.folder-rows>[data-find]')].some(r => !r.hidden);
}

// The "Folder" field: type a name (a new one makes the folder) or pick one of the list's folders.
export function folderField(
  siblings,
  { label = 'Folder', hint = 'Groups it in the list. Type a new name to make a folder.' } = {}
) {
  return {
    key: 'folder',
    type: 'custom',
    render: (obj, rerender) => {
      const id = 'dl-folders-' + Math.random().toString(36).slice(2, 8);
      const input = el('input', {
        type: 'text',
        placeholder: 'No folder',
        list: id,
        value: obj.folder || '',
        'aria-label': label
      });
      const save = () => {
        const v = input.value.trim();
        if (v) obj.folder = v.slice(0, 60);
        else delete obj.folder;
        markChanged();
        rerender();
      };
      input.onchange = save;
      return el(
        'div',
        { class: 'field' },
        el('label', { text: label }),
        input,
        el('datalist', { id }, ...folderNames(siblings()).map(n => el('option', { value: n }))),
        hint ? el('small', { class: 'hint', text: hint }) : null
      );
    }
  };
}
