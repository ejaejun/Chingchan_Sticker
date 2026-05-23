// ── Firebase ─────────────────────────────────────────────
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js';
import {
  getFirestore, doc, setDoc, onSnapshot,
  collection, addDoc, updateDoc, deleteDoc
} from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';

const firebaseConfig = {
  apiKey: "AIzaSyC9QdgTpjkBNUkat5ucv9CD0YmYKyKxDPA",
  authDomain: "reward-stickers-d4222.firebaseapp.com",
  projectId: "reward-stickers-d4222",
  storageBucket: "reward-stickers-d4222.firebasestorage.app",
  messagingSenderId: "396104699470",
  appId: "1:396104699470:web:39cb5940308fa679dbbd1f",
  measurementId: "G-ET93V39L0D"
};

const firebaseApp = initializeApp(firebaseConfig);
const db = getFirestore(firebaseApp);

// ── Firestore refs ───────────────────────────────────────
const grapesDocRef = doc(db, 'board', 'grapes');
const commentsColRef = collection(db, 'comments');

// ── Config ───────────────────────────────────────────────
const STICKERS = ['⭐', '🌸', '🦋', '🍀', '🌈', '🎀', '🍭', '🐱', '🐸', '❤️', '✨', '🌙'];
const GRAPE_ROWS = [5, 4, 3, 2, 1];
const GRAPE_COUNT = GRAPE_ROWS.reduce((a, b) => a + b, 0);

// ── State ────────────────────────────────────────────────
let grapes = Array.from({ length: GRAPE_COUNT }, (_, i) => ({ id: i, sticker: null }));
let selectedSticker = STICKERS[0];

let items = []; // { firestoreId, text, x, y }
let dragging = null;
let editingCommentId = null; // Firestore doc id

// ── DOM refs ─────────────────────────────────────────────
const board = document.getElementById('board');
const bgColorInput = document.getElementById('bg-color-input');
const addCommentBtn = document.getElementById('add-comment-btn');
const resetBtn = document.getElementById('reset-btn');
const commentModal = document.getElementById('comment-modal');
const commentTextarea = document.getElementById('comment-textarea');
const commentSaveBtn = document.getElementById('comment-save-btn');
const commentCancelBtn = document.getElementById('comment-cancel-btn');

// ── Init ─────────────────────────────────────────────────
function init() {
  buildStickerPicker();
  buildGrapeGrid();
  bindToolbarEvents();
  bindBoardEvents();
  bindModalEvents();
  syncGrapes();
  syncComments();
}

// ── Sticker picker ───────────────────────────────────────
function buildStickerPicker() {
  const container = document.getElementById('sticker-selector');
  STICKERS.forEach((emoji, i) => {
    const btn = document.createElement('button');
    btn.className = 'sticker-btn';
    btn.textContent = emoji;
    btn.title = `Select ${emoji}`;
    if (i === 0) btn.classList.add('selected');
    btn.addEventListener('click', () => {
      container.querySelectorAll('.sticker-btn').forEach(b => b.classList.remove('selected'));
      btn.classList.add('selected');
      selectedSticker = emoji;
    });
    container.appendChild(btn);
  });
}

// ── Grape grid ───────────────────────────────────────────
function buildGrapeGrid() {
  const grid = document.getElementById('grape-grid');
  grid.innerHTML = '';
  let idx = 0;
  GRAPE_ROWS.forEach(count => {
    const row = document.createElement('div');
    row.className = 'grape-row';
    for (let i = 0; i < count; i++) {
      const el = document.createElement('div');
      el.className = 'grape';
      el.dataset.id = idx;
      el.addEventListener('click', () => clickGrape(Number(el.dataset.id)));
      row.appendChild(el);
      idx++;
    }
    grid.appendChild(row);
  });
}

function clickGrape(id) {
  grapes[id].sticker = grapes[id].sticker ? null : selectedSticker;
  renderGrape(id);
  checkComplete();
  saveGrapes();
}

function renderGrape(id) {
  const el = document.querySelector(`.grape[data-id="${id}"]`);
  if (!el) return;
  const grape = grapes[id];
  if (grape.sticker) {
    el.classList.add('filled');
    el.textContent = grape.sticker;
  } else {
    el.classList.remove('filled');
    el.textContent = '';
  }
}

function renderGrapes() {
  grapes.forEach((_, id) => renderGrape(id));
}

function checkComplete() {
  const banner = document.getElementById('complete-banner');
  if (grapes.every(g => g.sticker)) {
    banner.classList.remove('hidden');
  } else {
    banner.classList.add('hidden');
  }
}

function resetGrapes() {
  grapes.forEach(g => { g.sticker = null; });
  renderGrapes();
  checkComplete();
  saveGrapes();
}

// ── Firestore: grapes ─────────────────────────────────────
async function saveGrapes() {
  await setDoc(grapesDocRef, { grapes: grapes.map(g => g.sticker) });
}

function syncGrapes() {
  onSnapshot(grapesDocRef, snap => {
    if (!snap.exists()) return;
    const arr = snap.data().grapes;
    arr.forEach((sticker, id) => { grapes[id].sticker = sticker; });
    renderGrapes();
    checkComplete();
  });
}

// ── Firestore: comments ───────────────────────────────────
function syncComments() {
  onSnapshot(commentsColRef, snap => {
    snap.docChanges().forEach(change => {
      const firestoreId = change.doc.id;
      const data = change.doc.data();

      if (change.type === 'added') {
        const item = { firestoreId, ...data };
        items.push(item);
        renderComment(item);

      } else if (change.type === 'modified') {
        const item = items.find(i => i.firestoreId === firestoreId);
        if (!item) return;
        item.text = data.text;
        const el = board.querySelector(`.comment-card[data-id="${firestoreId}"]`);
        if (el) el.querySelector('span').textContent = data.text;
        // Only sync position if this card is not being dragged
        const isDragging = dragging?.item?.firestoreId === firestoreId;
        if (!isDragging) {
          item.x = data.x;
          item.y = data.y;
          if (el) {
            el.style.left = data.x + 'px';
            el.style.top = data.y + 'px';
          }
        }

      } else if (change.type === 'removed') {
        items = items.filter(i => i.firestoreId !== firestoreId);
        const el = board.querySelector(`.comment-card[data-id="${firestoreId}"]`);
        if (el) el.remove();
      }
    });
  });
}

// ── Comment placement ─────────────────────────────────────
async function placeComment(text) {
  const boardRect = board.getBoundingClientRect();
  const x = Math.random() * (boardRect.width - 180) + 20;
  const y = Math.random() * (boardRect.height - 80) + 20;
  await addDoc(commentsColRef, { text, x, y });
  // onSnapshot handles rendering
}

// ── Render comment ────────────────────────────────────────
function renderComment(item) {
  const el = document.createElement('div');
  el.className = 'comment-card';
  el.dataset.id = item.firestoreId;
  el.style.left = item.x + 'px';
  el.style.top = item.y + 'px';

  const textNode = document.createElement('span');
  textNode.textContent = item.text;
  el.appendChild(textNode);

  const editBtn = document.createElement('button');
  editBtn.className = 'edit-btn';
  editBtn.textContent = '✏️ Edit';
  editBtn.addEventListener('click', e => {
    e.stopPropagation();
    openEditCommentModal(item);
  });
  el.appendChild(editBtn);

  const del = makeDeleteBtn(async () => {
    await deleteDoc(doc(db, 'comments', item.firestoreId));
  });
  el.appendChild(del);

  makeDraggable(el, item);
  board.appendChild(el);
}

function makeDeleteBtn(onDelete) {
  const btn = document.createElement('button');
  btn.className = 'delete-btn';
  btn.textContent = '✕';
  btn.addEventListener('click', e => {
    e.stopPropagation();
    onDelete();
  });
  return btn;
}

// ── Drag ─────────────────────────────────────────────────
function makeDraggable(el, item) {
  el.addEventListener('mousedown', e => {
    if (e.target.classList.contains('delete-btn') || e.target.classList.contains('edit-btn')) return;
    e.preventDefault();
    const rect = el.getBoundingClientRect();
    dragging = { el, item, offsetX: e.clientX - rect.left, offsetY: e.clientY - rect.top };
  });
}

function bindBoardEvents() {
  document.addEventListener('mousemove', e => {
    if (!dragging) return;
    const boardRect = board.getBoundingClientRect();
    const x = e.clientX - boardRect.left - dragging.offsetX;
    const y = e.clientY - boardRect.top - dragging.offsetY;
    dragging.item.x = x;
    dragging.item.y = y;
    dragging.el.style.left = x + 'px';
    dragging.el.style.top = y + 'px';
  });

  document.addEventListener('mouseup', async () => {
    if (dragging) {
      const { firestoreId, x, y } = dragging.item;
      dragging = null; // clear before await so isDragging check works in snapshot
      await updateDoc(doc(db, 'comments', firestoreId), { x, y });
    }
  });
}

// ── Toolbar events ───────────────────────────────────────
function bindToolbarEvents() {
  bgColorInput.addEventListener('input', e => {
    board.style.backgroundColor = e.target.value;
  });
  addCommentBtn.addEventListener('click', openNewCommentModal);
  resetBtn.addEventListener('click', resetGrapes);
}

// ── Comment modal ─────────────────────────────────────────
function openNewCommentModal() {
  editingCommentId = null;
  commentTextarea.value = '';
  commentModal.classList.remove('hidden');
  commentTextarea.focus();
}

function openEditCommentModal(item) {
  editingCommentId = item.firestoreId;
  commentTextarea.value = item.text;
  commentModal.classList.remove('hidden');
  commentTextarea.focus();
}

function closeCommentModal() {
  commentModal.classList.add('hidden');
  editingCommentId = null;
}

function bindModalEvents() {
  commentSaveBtn.addEventListener('click', async () => {
    const text = commentTextarea.value.trim();
    if (!text) return;

    if (editingCommentId !== null) {
      await updateDoc(doc(db, 'comments', editingCommentId), { text });
    } else {
      await placeComment(text);
    }

    closeCommentModal();
  });

  commentCancelBtn.addEventListener('click', closeCommentModal);

  commentModal.addEventListener('click', e => {
    if (e.target === commentModal) closeCommentModal();
  });

  commentTextarea.addEventListener('keydown', e => {
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) commentSaveBtn.click();
    if (e.key === 'Escape') closeCommentModal();
  });
}

// ── Start ─────────────────────────────────────────────────
init();
