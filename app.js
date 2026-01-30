import { db } from './firebase-config.js';
import {
  ref,
  push,
  set,
  get,
  update,
  remove,
  query,
  orderByChild,
  equalTo,
  onValue,
  serverTimestamp
} from 'firebase/database';

// State
let currentUser = null;
let currentStore = null;
let unsubscribers = [];

// DOM Elements
const loginScreen = document.getElementById('login-screen');
const mainScreen = document.getElementById('main-screen');
const usernameInput = document.getElementById('username');
const passwordInput = document.getElementById('password');
const loginBtn = document.getElementById('login-btn');
const loginError = document.getElementById('login-error');
const logoutBtn = document.getElementById('logout-btn');
const appTitle = document.getElementById('app-title');
const modalOverlay = document.getElementById('modal-overlay');
const modal = document.getElementById('modal');

// Initialize
document.addEventListener('DOMContentLoaded', init);

function init() {
  setupEventListeners();
  checkSession();
}

function setupEventListeners() {
  loginBtn.addEventListener('click', handleLogin);
  logoutBtn.addEventListener('click', handleLogout);
  
  passwordInput.addEventListener('keypress', (e) => {
    if (e.key === 'Enter') handleLogin();
  });

  // Tab navigation
  document.querySelectorAll('.tab').forEach(tab => {
    tab.addEventListener('click', () => switchTab(tab.dataset.tab));
  });

  // Modal close on overlay click
  modalOverlay.addEventListener('click', (e) => {
    if (e.target === modalOverlay) closeModal();
  });

  // Action buttons
  document.getElementById('alert-btn').addEventListener('click', showAlertsModal);
  document.getElementById('add-product-btn').addEventListener('click', () => showProductModal());
  document.getElementById('add-store-btn').addEventListener('click', () => showStoreModal());
  document.getElementById('add-user-btn').addEventListener('click', () => showUserModal());
}

async function handleLogin() {
  const username = usernameInput.value.trim();
  const password = passwordInput.value;
  
  loginError.textContent = '';

  if (!username || !password) {
    loginError.textContent = 'Preencha todos os campos';
    return;
  }

  try {
    // Check admin
    if (username === 'admin' && password === '1234') {
      currentUser = {
        id: 'admin',
        username: 'admin',
        isAdmin: true,
        storeId: null
      };
      sessionStorage.setItem('user', JSON.stringify(currentUser));
      showMainScreen();
      return;
    }

    // Check regular users - get all users and find match
    const usersSnapshot = await get(ref(db, 'users'));
    
    if (!usersSnapshot.exists()) {
      loginError.textContent = 'Usuário não encontrado';
      return;
    }

    let userDocId = null;
    let userData = null;
    
    usersSnapshot.forEach(child => {
      const user = child.val();
      if (user.username === username) {
        userDocId = child.key;
        userData = user;
      }
    });

    if (!userData) {
      loginError.textContent = 'Usuário não encontrado';
      return;
    }

    if (userData.password !== password) {
      loginError.textContent = 'Senha incorreta';
      return;
    }

    currentUser = {
      id: userDocId,
      username: userData.username,
      isAdmin: false,
      storeId: userData.storeId
    };

    sessionStorage.setItem('user', JSON.stringify(currentUser));
    showMainScreen();
  } catch (error) {
    console.error('Login error:', error);
    loginError.textContent = 'Erro ao fazer login: ' + error.message;
  }
}

function handleLogout() {
  sessionStorage.removeItem('user');
  currentUser = null;
  currentStore = null;
  unsubscribers.forEach(unsub => unsub());
  unsubscribers = [];
  loginScreen.classList.add('active');
  mainScreen.classList.remove('active');
  usernameInput.value = '';
  passwordInput.value = '';
}

function checkSession() {
  const savedUser = sessionStorage.getItem('user');
  if (savedUser) {
    currentUser = JSON.parse(savedUser);
    showMainScreen();
  }
}



function loadData() {
  loadProducts();
  
  if (currentUser.isAdmin) {
    loadTemplates();
    loadStores();
    loadUsers();
    loadActions();
  }
}

async function loadProducts() {
  const productsList = document.getElementById('products-list');
  
  let productsQuery;
  if (currentUser.isAdmin) {
    productsQuery = ref(db, 'products');
  } else {
    productsQuery = query(ref(db, 'products'), orderByChild('storeId'), equalTo(currentUser.storeId));
  }

  const unsubscribe = onValue(productsQuery, (snapshot) => {
    productsList.innerHTML = '';
    
    if (!snapshot.exists()) {
      productsList.innerHTML = '<div class="empty-state">Nenhum produto cadastrado</div>';
      return;
    }

    snapshot.forEach((child) => {
      const product = { id: child.key, ...child.val() };
      const item = createProductItem(product);
      productsList.appendChild(item);
    });
  });

  unsubscribers.push(unsubscribe);
}

function createProductItem(product) {
  const div = document.createElement('div');
  div.className = 'list-item product-item';
  
  const expiryDate = product.expiryDate ? new Date(product.expiryDate) : null;
  const daysUntilExpiry = expiryDate ? Math.ceil((expiryDate - new Date()) / (1000 * 60 * 60 * 24)) : null;
  
  let badges = '';
  if (product.quantity <= (product.minQuantity || 10)) {
    badges += '<span class="badge low">Estoque Baixo</span>';
  }
  if (daysUntilExpiry !== null && daysUntilExpiry <= 0) {
    badges += ' <span class="badge expired">Vencido</span>';
  } else if (daysUntilExpiry !== null && daysUntilExpiry <= (product.alertDays || 7)) {
    badges += ` <span class="badge expiring">Vence em ${daysUntilExpiry} dias</span>`;
  }

  const imageUrl = product.imageUrl || 'https://via.placeholder.com/100';

  div.innerHTML = `
    <div class="product-header">
      <img src="${imageUrl}" alt="${product.name}" class="product-image">
      <div class="product-info">
        <h3>${product.name}</h3>
        ${product.category ? `<p class="category">${product.category}</p>` : ''}
      </div>
    </div>
    <div class="product-details">
      <p>Quantidade: ${product.quantity}</p>
      <p>Quantidade Mínima: ${product.minQuantity || 10}</p>
      ${expiryDate ? `<p>Validade: ${expiryDate.toLocaleDateString('pt-BR')}</p>` : ''}
      ${badges}
    </div>
    <div class="actions">
      <button onclick="window.removeStock('${product.id}')" style="font-size: 20px; font-weight: bold;">−</button>
      <button onclick="window.addStock('${product.id}')" style="font-size: 20px; font-weight: bold;">+</button>
    </div>
  `;
  
  return div;
}

async function loadTemplates() {
  const templatesList = document.getElementById('templates-list');
  
  const unsubscribe = onValue(ref(db, 'product_templates'), (snapshot) => {
    templatesList.innerHTML = '';
    
    if (!snapshot.exists()) {
      templatesList.innerHTML = '<div class="empty-state">Nenhum produto cadastrado</div>';
      return;
    }

    snapshot.forEach((child) => {
      const template = { id: child.key, ...child.val() };
      const div = document.createElement('div');
      div.className = 'list-item';
      div.innerHTML = `
        <h3>${template.name}</h3>
        <p class="category">${template.category}</p>
      `;
      templatesList.appendChild(div);
    });
  });

  unsubscribers.push(unsubscribe);
}

async function showAlertsModal() {
  let productsQuery;
  if (currentUser.isAdmin) {
    productsQuery = ref(db, 'products');
  } else {
    productsQuery = query(ref(db, 'products'), orderByChild('storeId'), equalTo(currentUser.storeId));
  }

  const snapshot = await get(productsQuery);
  const alerts = [];

  if (snapshot.exists()) {
    snapshot.forEach((child) => {
      const product = { id: child.key, ...child.val() };
      
      // Check low stock
      if (product.quantity <= product.minQuantity) {
        alerts.push({
          type: 'low-stock',
          product: product.name,
          store: product.storeName || '',
          message: `Estoque baixo: ${product.quantity} unidades`,
          critical: product.quantity === 0
        });
      }

      // Check expiry
      if (product.expiryDate) {
        const expiryDate = new Date(product.expiryDate);
        const daysUntilExpiry = Math.ceil((expiryDate - new Date()) / (1000 * 60 * 60 * 24));
        
        if (daysUntilExpiry <= 0) {
          alerts.push({
            type: 'expired',
            product: product.name,
            store: product.storeName || '',
            message: 'Produto vencido',
            critical: true
          });
        } else if (daysUntilExpiry <= product.alertDays) {
          alerts.push({
            type: 'expiring',
            product: product.name,
            store: product.storeName || '',
            message: `Vence em ${daysUntilExpiry} dias`,
            critical: daysUntilExpiry <= 3
          });
        }
      }
    });
  }

  let alertsHtml = '';
  if (alerts.length === 0) {
    alertsHtml = '<div class="empty-state">Nenhum alerta no momento</div>';
  } else {
    alerts.forEach(alert => {
      alertsHtml += `
        <div class="list-item alert-item ${alert.critical ? 'critical' : ''}">
          <h3>${alert.product}</h3>
          ${currentUser.isAdmin && alert.store ? `<p style="font-size: 12px; color: #666;">Loja: ${alert.store}</p>` : ''}
          <p>${alert.message}</p>
        </div>
      `;
    });
  }

  const content = `
    <h2>🔔 Alertas</h2>
    <div style="max-height: 60vh; overflow-y: auto;">
      ${alertsHtml}
    </div>
    <div class="modal-actions">
      <button type="button" class="primary" onclick="window.closeModal()">Fechar</button>
    </div>
  `;
  
  showModal(content);
}

async function loadStores() {
  const storesList = document.getElementById('stores-list');
  
  const unsubscribe = onValue(ref(db, 'stores'), (snapshot) => {
    storesList.innerHTML = '';
    
    if (!snapshot.exists()) {
      storesList.innerHTML = '<div class="empty-state">Nenhuma loja cadastrada</div>';
      return;
    }

    snapshot.forEach((child) => {
      const store = { id: child.key, ...child.val() };
      const div = document.createElement('div');
      div.className = 'list-item';
      div.innerHTML = `
        <h3>${store.name}</h3>
        <p>${store.address}</p>
      `;
      storesList.appendChild(div);
    });
  });

  unsubscribers.push(unsubscribe);
}

async function loadUsers() {
  const usersList = document.getElementById('users-list');
  
  const unsubscribe = onValue(ref(db, 'users'), async (snapshot) => {
    usersList.innerHTML = '';
    
    if (!snapshot.exists()) {
      usersList.innerHTML = '<div class="empty-state">Nenhum usuário cadastrado</div>';
      return;
    }

    // Load stores for display
    const storesSnapshot = await get(ref(db, 'stores'));
    const stores = {};
    if (storesSnapshot.exists()) {
      storesSnapshot.forEach(child => {
        stores[child.key] = child.val().name;
      });
    }

    snapshot.forEach((child) => {
      const user = { id: child.key, ...child.val() };
      const div = document.createElement('div');
      div.className = 'list-item';
      div.innerHTML = `
        <h3>${user.username}</h3>
        <p>Loja: ${stores[user.storeId] || 'N/A'}</p>
      `;
      usersList.appendChild(div);
    });
  });

  unsubscribers.push(unsubscribe);
}

async function loadActions() {
  const actionsList = document.getElementById('actions-list');
  
  const actionsQuery = query(ref(db, 'actions'), orderByChild('timestamp'));
  
  const unsubscribe = onValue(actionsQuery, async (snapshot) => {
    actionsList.innerHTML = '';
    
    if (!snapshot.exists()) {
      actionsList.innerHTML = '<div class="empty-state">Nenhuma ação registrada</div>';
      return;
    }

    const actions = [];
    snapshot.forEach((child) => {
      actions.unshift({ id: child.key, ...child.val() });
    });

    actions.forEach((action) => {
      const div = document.createElement('div');
      div.className = 'list-item';
      
      const timestamp = action.timestamp ? new Date(action.timestamp) : new Date();
      
      div.innerHTML = `
        <h3>${action.action}</h3>
        <p>Usuário: ${action.username}</p>
        <p>Detalhes: ${action.details}</p>
        <p style="font-size: 12px; color: #999;">${timestamp.toLocaleString('pt-BR')}</p>
      `;
      actionsList.appendChild(div);
    });
  });

  unsubscribers.push(unsubscribe);
}

function switchTab(tabName) {
  document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
  document.querySelectorAll('.tab-content').forEach(c => c.classList.remove('active'));
  
  document.querySelector(`[data-tab="${tabName}"]`).classList.add('active');
  document.getElementById(`${tabName}-tab`).classList.add('active');
}

function showModal(content) {
  modal.innerHTML = content;
  modalOverlay.classList.add('active');
}

function closeModal() {
  modalOverlay.classList.remove('active');
}

async function logAction(action, details) {
  try {
    await push(ref(db, 'actions'), {
      action,
      details,
      username: currentUser.username,
      userId: currentUser.id,
      timestamp: serverTimestamp()
    });
  } catch (error) {
    console.error('Error logging action:', error);
  }
}

// Product Template Modal (Admin)
async function showTemplateModal() {
  const content = `
    <h2>Criar Produto</h2>
    <form id="template-form">
      <div class="form-group">
        <label>Nome</label>
        <input type="text" id="template-name" required>
      </div>
      <div class="form-group">
        <label>Categoria</label>
        <input type="text" id="template-category" required>
      </div>
      <div class="modal-actions">
        <button type="button" class="secondary" onclick="window.closeModal()">Cancelar</button>
        <button type="submit" class="primary">Criar</button>
      </div>
    </form>
  `;
  
  showModal(content);
  
  document.getElementById('template-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    
    const templateData = {
      name: document.getElementById('template-name').value,
      category: document.getElementById('template-category').value
    };

    try {
      await push(ref(db, 'product_templates'), templateData);
      await logAction('Produto Criado', `Produto: ${templateData.name}`);
      closeModal();
    } catch (error) {
      console.error('Error adding template:', error);
      alert('Erro ao criar produto');
    }
  });
}

// Product Modal (User)
async function showProductModal() {
  const templatesSnapshot = await get(ref(db, 'product_templates'));
  let templatesOptions = '';
  
  if (templatesSnapshot.exists()) {
    templatesSnapshot.forEach(child => {
      const template = child.val();
      templatesOptions += `<option value="${child.key}" data-name="${template.name}" data-category="${template.category}">${template.name} - ${template.category}</option>`;
    });
  }

  const content = `
    <h2>Adicionar Produto ao Estoque</h2>
    <form id="product-form">
      <div class="form-group">
        <label>Produto</label>
        <select id="product-template" required>
          <option value="">Selecione um produto</option>
          ${templatesOptions}
        </select>
      </div>
      <div class="form-group">
        <label>Imagem do Produto</label>
        <input type="url" id="product-image-url" placeholder="URL da imagem (https://...)">
        <div style="text-align: center; margin: 8px 0; color: #999; font-size: 12px;">OU</div>
        <input type="file" id="product-image-file" accept="image/*">
      </div>
      <div class="form-group">
        <label>Quantidade</label>
        <input type="number" id="product-quantity" min="0" required>
      </div>
      <div class="form-group">
        <label>Quantidade Mínima (Alerta)</label>
        <input type="number" id="product-min-quantity" min="1" value="10" required>
      </div>
      <div class="form-group">
        <label>Data de Validade</label>
        <input type="date" id="product-expiry" required>
      </div>
      <div class="form-group">
        <label>Alertar Validade (dias antes)</label>
        <input type="number" id="product-alert-days" min="1" value="7" required>
      </div>
      <div class="modal-actions">
        <button type="button" class="secondary" onclick="window.closeModal()">Cancelar</button>
        <button type="submit" class="primary">Salvar</button>
      </div>
    </form>
  `;
  
  showModal(content);
  
  document.getElementById('product-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    
    const templateSelect = document.getElementById('product-template');
    const selectedOption = templateSelect.options[templateSelect.selectedIndex];
    
    const imageFile = document.getElementById('product-image-file').files[0];
    const imageUrl = document.getElementById('product-image-url').value;
    
    let finalImageUrl = imageUrl || null;
    
    if (imageFile) {
      // Convert file to base64
      const reader = new FileReader();
      const base64Promise = new Promise((resolve) => {
        reader.onload = (e) => resolve(e.target.result);
        reader.readAsDataURL(imageFile);
      });
      finalImageUrl = await base64Promise;
    }
    
    const productData = {
      templateId: templateSelect.value,
      name: selectedOption.dataset.name,
      category: selectedOption.dataset.category,
      imageUrl: finalImageUrl,
      quantity: parseInt(document.getElementById('product-quantity').value),
      minQuantity: parseInt(document.getElementById('product-min-quantity').value),
      expiryDate: document.getElementById('product-expiry').value,
      alertDays: parseInt(document.getElementById('product-alert-days').value),
      storeId: currentUser.storeId,
      storeName: currentStore?.name || ''
    };

    try {
      await push(ref(db, 'products'), productData);
      await logAction('Produto Adicionado ao Estoque', `Produto: ${productData.name}, Quantidade: ${productData.quantity}`);
      closeModal();
    } catch (error) {
      console.error('Error adding product:', error);
      alert('Erro ao adicionar produto');
    }
  });
}

// Store Modal
function showStoreModal() {
  const content = `
    <h2>Criar Loja</h2>
    <form id="store-form">
      <div class="form-group">
        <label>Nome da Loja</label>
        <input type="text" id="store-name" required>
      </div>
      <div class="form-group">
        <label>Endereço</label>
        <textarea id="store-address" required></textarea>
      </div>
      <div class="modal-actions">
        <button type="button" class="secondary" onclick="window.closeModal()">Cancelar</button>
        <button type="submit" class="primary">Criar</button>
      </div>
    </form>
  `;
  
  showModal(content);
  
  document.getElementById('store-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    
    const storeData = {
      name: document.getElementById('store-name').value,
      address: document.getElementById('store-address').value
    };

    try {
      await push(ref(db, 'stores'), storeData);
      await logAction('Loja Criada', `Loja: ${storeData.name}`);
      closeModal();
    } catch (error) {
      console.error('Error adding store:', error);
      alert('Erro ao criar loja');
    }
  });
}

// User Modal
async function showUserModal() {
  const storesSnapshot = await get(ref(db, 'stores'));
  let storesOptions = '';
  
  if (storesSnapshot.exists()) {
    storesSnapshot.forEach(child => {
      storesOptions += `<option value="${child.key}">${child.val().name}</option>`;
    });
  }

  const content = `
    <h2>Criar Usuário</h2>
    <form id="user-form">
      <div class="form-group">
        <label>Nome de Usuário</label>
        <input type="text" id="user-username" required>
      </div>
      <div class="form-group">
        <label>Senha</label>
        <input type="password" id="user-password" required>
      </div>
      <div class="form-group">
        <label>Loja</label>
        <select id="user-store" required>
          <option value="">Selecione uma loja</option>
          ${storesOptions}
        </select>
      </div>
      <div class="modal-actions">
        <button type="button" class="secondary" onclick="window.closeModal()">Cancelar</button>
        <button type="submit" class="primary">Criar</button>
      </div>
    </form>
  `;
  
  showModal(content);
  
  document.getElementById('user-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    
    const userData = {
      username: document.getElementById('user-username').value,
      password: document.getElementById('user-password').value,
      storeId: document.getElementById('user-store').value
    };

    try {
      await push(ref(db, 'users'), userData);
      await logAction('Usuário Criado', `Usuário: ${userData.username}`);
      closeModal();
    } catch (error) {
      console.error('Error adding user:', error);
      alert('Erro ao criar usuário');
    }
  });
}

// Stock operations
async function addStock(productId) {
  try {
    const productRef = ref(db, `products/${productId}`);
    const productSnapshot = await get(productRef);
    const currentQuantity = productSnapshot.val().quantity;
    const productName = productSnapshot.val().name;

    await update(productRef, {
      quantity: currentQuantity + 1
    });

    await logAction('Estoque Adicionado', `Produto: ${productName}, Quantidade: +1`);
  } catch (error) {
    console.error('Error adding stock:', error);
    alert('Erro ao adicionar estoque');
  }
}

async function removeStock(productId) {
  try {
    const productRef = ref(db, `products/${productId}`);
    const productSnapshot = await get(productRef);
    const currentQuantity = productSnapshot.val().quantity;
    const productName = productSnapshot.val().name;

    if (currentQuantity <= 0) {
      alert('Quantidade já está em zero');
      return;
    }

    await update(productRef, {
      quantity: currentQuantity - 1
    });

    await logAction('Estoque Retirado', `Produto: ${productName}, Quantidade: -1`);
  } catch (error) {
    console.error('Error removing stock:', error);
    alert('Erro ao retirar estoque');
  }
}



// Setup admin template button
function setupAdminButtons() {
  const addTemplateBtn = document.getElementById('add-template-btn');
  if (addTemplateBtn) {
    addTemplateBtn.addEventListener('click', showTemplateModal);
  }
}

// Call in showMainScreen after admin check
async function showMainScreen() {
  loginScreen.classList.remove('active');
  mainScreen.classList.add('active');

  // Show/hide admin tabs
  const adminTabs = document.querySelectorAll('.admin-only');
  adminTabs.forEach(tab => {
    tab.style.display = currentUser.isAdmin ? 'block' : 'none';
  });

  // Set title
  if (currentUser.isAdmin) {
    appTitle.textContent = 'Admin - Sistema de Estoque';
    setupAdminButtons();
  } else {
    // Load store name
    if (currentUser.storeId) {
      const storeSnapshot = await get(ref(db, `stores/${currentUser.storeId}`));
      if (storeSnapshot.exists()) {
        currentStore = storeSnapshot.val();
        appTitle.textContent = currentStore.name;
      }
    }
  }

  loadData();
}

// Expose functions to window
window.closeModal = closeModal;
window.addStock = addStock;
window.removeStock = removeStock;