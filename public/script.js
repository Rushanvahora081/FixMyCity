let currentUser = null;
let currentPage = 1;
let complaintsPerPage = 12;
let categoryChart = null;

const API_BASE_URL = '/api';

document.addEventListener('DOMContentLoaded', function() {
    initializeApp();
});

async function initializeApp() {
    const token = localStorage.getItem('token');
    if (token) {
        try {
            await loadUserProfile();
        } catch (error) {
            console.error('Failed to load user profile:', error);
            localStorage.removeItem('token');
        }
    }

    setupEventListeners();
    await loadPublicDashboard();
    await loadComplaints();
    setupNavigation();
}

function setupEventListeners() {
    document.getElementById('nav-toggle').addEventListener('click', toggleMobileMenu);
    document.getElementById('login-btn').addEventListener('click', () => showModal('login-modal'));
    document.getElementById('register-btn').addEventListener('click', () => showModal('register-modal'));
    document.getElementById('logout-btn').addEventListener('click', logout);
    document.getElementById('login-modal-close').addEventListener('click', () => hideModal('login-modal'));
    document.getElementById('register-modal-close').addEventListener('click', () => hideModal('register-modal'));
    document.getElementById('report-modal-close').addEventListener('click', () => hideModal('report-modal'));
    document.getElementById('show-register').addEventListener('click', (e) => {
        e.preventDefault();
        hideModal('login-modal');
        showModal('register-modal');
    });
    document.getElementById('show-login').addEventListener('click', (e) => {
        e.preventDefault();
        hideModal('register-modal');
        showModal('login-modal');
    });
    document.getElementById('login-form').addEventListener('submit', handleLogin);
    document.getElementById('register-form').addEventListener('submit', handleRegister);
    document.getElementById('report-form').addEventListener('submit', handleReportIssue);
    document.getElementById('report-issue-btn').addEventListener('click', () => {
        if (currentUser) {
            showModal('report-modal');
        } else {
            showModal('login-modal');
        }
    });
    document.getElementById('view-dashboard-btn').addEventListener('click', () => {
        showSection('dashboard');
    });
    document.getElementById('category-filter').addEventListener('change', loadComplaints);
    document.getElementById('ward-filter').addEventListener('change', loadComplaints);
    document.getElementById('status-filter').addEventListener('change', loadComplaints);
    document.getElementById('sort-filter').addEventListener('change', loadComplaints);
    document.querySelectorAll('.tab-btn').forEach(btn => {
        btn.addEventListener('click', (e) => {
            const tab = e.target.dataset.tab;
            switchLeaderboardTab(tab);
        });
    });
    document.getElementById('issue-images').addEventListener('change', handleImagePreview);
    document.getElementById('admin-link').addEventListener('click', (e) => {
        e.preventDefault();
        showSection('admin');
    });

    const categorySelect = document.getElementById('issue-category');
    if (categorySelect) {
        categorySelect.addEventListener('change', updateSubcategoryPlaceholder);
        updateSubcategoryPlaceholder();
    }
}

function setupNavigation() {
    const navLinks = document.querySelectorAll('.nav-link');
    navLinks.forEach(link => {
        link.addEventListener('click', (e) => {
            e.preventDefault();
            const section = link.getAttribute('href').substring(1);
            showSection(section);
            navLinks.forEach(l => l.classList.remove('active'));
            link.classList.add('active');
        });
    });
}

function toggleMobileMenu() {
    const navMenu = document.getElementById('nav-menu');
    const navToggle = document.getElementById('nav-toggle');
    
    navMenu.classList.toggle('active');
    navToggle.classList.toggle('active');
}

function showSection(sectionId) {
    document.querySelectorAll('section').forEach(section => {
        section.style.display = 'none';
    });
    const targetSection = document.getElementById(sectionId);
    if (targetSection) {
        targetSection.style.display = 'block';
        targetSection.scrollIntoView({ behavior: 'smooth' });
    }
    switch (sectionId) {
        case 'dashboard':
            loadPublicDashboard();
            break;
        case 'complaints':
            bindComplaintFilterEvents();
            loadComplaints(1);
            break;
        case 'leaderboard':
            loadLeaderboard();
            break;
        case 'admin':
            loadAdminDashboard();
            break;
    }
}

function bindComplaintFilterEvents() {
    const cat = document.getElementById('category-filter');
    const ward = document.getElementById('ward-filter');
    const status = document.getElementById('status-filter');
    const sort = document.getElementById('sort-filter');
    const handlers = ['change', 'input'];
    [cat, ward, status, sort].forEach(el => {
        if (!el) return;
        handlers.forEach(evt => {
            el.removeEventListener(evt, loadComplaints);
            el.addEventListener(evt, () => loadComplaints(1));
        });
    });
}

async function handleLogin(e) {
    e.preventDefault();
    
    const email = document.getElementById('login-email').value;
    const password = document.getElementById('login-password').value;
    
    try {
        showLoading();
        
        const response = await fetch(`${API_BASE_URL}/auth/login`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({ email, password }),
        });
        
        const data = await response.json();
        
        if (data.success) {
            localStorage.setItem('token', data.data.token);
            currentUser = data.data.user;
            updateUIForUser();
            hideModal('login-modal');
            showToast('Login successful!', 'success');
        } else {
            showToast(data.message || 'Login failed', 'error');
        }
    } catch (error) {
        console.error('Login error:', error);
        showToast('Login failed. Please try again.', 'error');
    } finally {
        hideLoading();
    }
}

async function handleRegister(e) {
    e.preventDefault();
    
    const formData = {
        name: document.getElementById('register-name').value,
        email: document.getElementById('register-email').value,
        phone: document.getElementById('register-phone').value,
        ward: document.getElementById('register-ward').value,
        address: document.getElementById('register-address').value,
        password: document.getElementById('register-password').value,
    };
    
    try {
        showLoading();
        
        const response = await fetch(`${API_BASE_URL}/auth/register`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify(formData),
        });
        
        const data = await response.json();
        
        if (data.success) {
            localStorage.setItem('token', data.data.token);
            currentUser = data.data.user;
            updateUIForUser();
            hideModal('register-modal');
            showToast('Registration successful!', 'success');
        } else {
            showToast(data.message || 'Registration failed', 'error');
        }
    } catch (error) {
        console.error('Registration error:', error);
        showToast('Registration failed. Please try again.', 'error');
    } finally {
        hideLoading();
    }
}

async function loadUserProfile() {
    const token = localStorage.getItem('token');
    if (!token) return;
    
    const response = await fetch(`${API_BASE_URL}/auth/me`, {
        headers: {
            'Authorization': `Bearer ${token}`,
        },
    });
    
    const data = await response.json();
    
    if (data.success) {
        currentUser = data.data.user;
        updateUIForUser();
    } else {
        throw new Error(data.message);
    }
}

function updateUIForUser() {
    if (currentUser) {
        document.getElementById('nav-auth').style.display = 'none';
        document.getElementById('nav-user').style.display = 'block';
        document.getElementById('user-name').textContent = currentUser.name;
        document.getElementById('user-avatar').src = currentUser.profilePicture || 'https://via.placeholder.com/40';
        if (['admin', 'commissioner'].includes(currentUser.role)) {
            document.getElementById('admin-link').style.display = 'block';
        }
    } else {
        document.getElementById('nav-auth').style.display = 'flex';
        document.getElementById('nav-user').style.display = 'none';
    }
}

function logout() {
    localStorage.removeItem('token');
    currentUser = null;
    updateUIForUser();
    showToast('Logged out successfully', 'success');
}

function showModal(modalId) {
    const modal = document.getElementById(modalId);
    modal.classList.add('active');
    document.body.style.overflow = 'hidden';
}

function hideModal(modalId) {
    const modal = document.getElementById(modalId);
    modal.classList.remove('active');
    document.body.style.overflow = 'auto';
    const form = modal.querySelector('form');
    if (form) {
        form.reset();
        const imagePreview = modal.querySelector('.image-preview');
        if (imagePreview) {
            imagePreview.innerHTML = '';
        }
    }
}

async function loadPublicDashboard() {
    try {
        const response = await fetch(`${API_BASE_URL}/public/dashboard`);
        const data = await response.json();
        
        if (data.success) {
            updateDashboardStats(data.data);
            renderCategoryChart(data.data.categoryBreakdown);
            renderWardStats(data.data.wardStats);
        }
    } catch (error) {
        console.error('Failed to load dashboard:', error);
    }
}

function updateDashboardStats(data) {
    const overview = data.overview;
    document.getElementById('total-complaints').textContent = overview.totalComplaints.toLocaleString();
    document.getElementById('resolved-complaints').textContent = overview.resolvedComplaints.toLocaleString();
    document.getElementById('resolution-rate').textContent = Math.round(overview.overallResolutionRate) + '%';
    document.getElementById('dashboard-total').textContent = overview.totalComplaints.toLocaleString();
    document.getElementById('dashboard-resolved').textContent = overview.resolvedComplaints.toLocaleString();
    document.getElementById('dashboard-pending').textContent = overview.pendingComplaints.toLocaleString();
}

function renderCategoryChart(categoryData) {
    const canvas = document.getElementById('category-chart');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (categoryChart) {
        categoryChart.destroy();
    }
    
    const labels = categoryData.map(item => item.category);
    const data = categoryData.map(item => item.total);
    const colors = [
        '#3b82f6', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#06b6d4'
    ];
    
    categoryChart = new Chart(ctx, {
        type: 'doughnut',
        data: {
            labels: labels,
            datasets: [{
                data: data,
                backgroundColor: colors,
                borderWidth: 0,
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: true,
            plugins: {
                legend: {
                    position: 'bottom',
                    labels: {
                        padding: 20,
                        usePointStyle: true,
                    }
                }
            }
        }
    });
}

function renderWardStats(wardData) {
    const container = document.getElementById('ward-list');
    if (!container) return;
    
    container.innerHTML = wardData.slice(0, 5).map(ward => `
        <div class="ward-item">
            <div class="ward-info">
                <div class="ward-name">Ward ${ward.ward}</div>
                <div class="ward-stats">
                    <span class="ward-total">${ward.total} total</span>
                    <span class="ward-resolved">${ward.resolved} resolved</span>
                </div>
            </div>
            <div class="ward-progress">
                <div class="progress-bar">
                    <div class="progress-fill" style="width: ${ward.resolutionRate}%"></div>
                </div>
                <span class="progress-text">${Math.round(ward.resolutionRate)}%</span>
            </div>
        </div>
    `).join('');
}

async function loadComplaints(page = 1) {
    try {
        showLoading();
        
        const filters = {
            page: page,
            limit: complaintsPerPage,
            category: document.getElementById('category-filter').value,
            ward: document.getElementById('ward-filter').value,
            status: document.getElementById('status-filter').value,
            sortBy: document.getElementById('sort-filter').value,
        };
        
        const queryParams = new URLSearchParams();
        Object.entries(filters).forEach(([key, value]) => {
            if (value) queryParams.append(key, value);
        });
        
        const response = await fetch(`${API_BASE_URL}/public/complaints?${queryParams}`);
        const data = await response.json();
        
        if (data.success) {
            renderComplaints(data.data.complaints);
            renderPagination(data.data.pagination);
        }
    } catch (error) {
        console.error('Failed to load complaints:', error);
        showToast('Failed to load complaints', 'error');
    } finally {
        hideLoading();
    }
}

function renderComplaints(complaints) {
    const container = document.getElementById('complaints-grid');
    if (!container) return;
    
    if (complaints.length === 0) {
        container.innerHTML = `
            <div class="no-complaints">
                <i class="fas fa-inbox"></i>
                <h3>No complaints found</h3>
                <p>Try adjusting your filters or check back later.</p>
            </div>
        `;
        return;
    }
    
    container.innerHTML = complaints.map(complaint => `
        <div class="complaint-card fade-in">
            <div class="complaint-header">
                <div class="complaint-id">${complaint.complaintId}</div>
                <div class="complaint-status status-${complaint.status}">${complaint.status.replace('_', ' ')}</div>
            </div>
            <div class="complaint-title">${complaint.title}</div>
            <div class="complaint-description">${complaint.description}</div>
            <div class="complaint-meta">
                <div class="complaint-category">${complaint.category}</div>
                <div class="complaint-ward">
                    <i class="fas fa-map-marker-alt"></i>
                    Ward ${complaint.location.ward}
                </div>
            </div>
            <div class="complaint-footer">
                <div class="complaint-date">${formatDate(complaint.createdAt)}</div>
                <div class="complaint-upvotes">
                    <i class="fas fa-thumbs-up"></i>
                    ${complaint.upvotes.count}
                </div>
            </div>
        </div>
    `).join('');
}

function renderPagination(pagination) {
    const container = document.getElementById('complaints-pagination');
    if (!container) return;
    
    if (pagination.pages <= 1) {
        container.innerHTML = '';
        return;
    }
    
    let paginationHTML = '';
    paginationHTML += `
        <button ${pagination.current === 1 ? 'disabled' : ''} 
                onclick="loadComplaints(${pagination.current - 1})">
            <i class="fas fa-chevron-left"></i>
        </button>
    `;
    for (let i = 1; i <= pagination.pages; i++) {
        if (i === pagination.current) {
            paginationHTML += `<button class="active">${i}</button>`;
        } else {
            paginationHTML += `<button onclick="loadComplaints(${i})">${i}</button>`;
        }
    }
    paginationHTML += `
        <button ${pagination.current === pagination.pages ? 'disabled' : ''} 
                onclick="loadComplaints(${pagination.current + 1})">
            <i class="fas fa-chevron-right"></i>
        </button>
    `;
    
    container.innerHTML = paginationHTML;
}

async function loadLeaderboard() {
    await loadDepartmentLeaderboard();
    await loadWardLeaderboard();
}

async function loadDepartmentLeaderboard() {
    try {
        const response = await fetch(`${API_BASE_URL}/public/dashboard`);
        const data = await response.json();
        
        if (data.success) {
            const container = document.getElementById('departments-leaderboard');
            container.innerHTML = data.data.departmentLeaderboard.map((dept, index) => `
                <div class="leaderboard-item">
                    <div class="leaderboard-rank rank-${index + 1}">${index + 1}</div>
                    <div class="leaderboard-info">
                        <div class="leaderboard-name">${dept.name}</div>
                        <div class="leaderboard-category">${dept.category}</div>
                    </div>
                    <div class="leaderboard-stats">
                        <div class="leaderboard-stat">
                            <div class="leaderboard-stat-value">${dept.totalComplaints}</div>
                            <div class="leaderboard-stat-label">Total</div>
                        </div>
                        <div class="leaderboard-stat">
                            <div class="leaderboard-stat-value">${Math.round(dept.resolutionRate)}%</div>
                            <div class="leaderboard-stat-label">Resolution</div>
                        </div>
                        <div class="leaderboard-stat">
                            <div class="leaderboard-stat-value">${dept.averageResolutionTime}h</div>
                            <div class="leaderboard-stat-label">Avg Time</div>
                        </div>
                    </div>
                </div>
            `).join('');
        }
    } catch (error) {
        console.error('Failed to load department leaderboard:', error);
    }
}

async function loadWardLeaderboard() {
    try {
        const response = await fetch(`${API_BASE_URL}/public/dashboard`);
        const data = await response.json();
        
        if (data.success) {
            const container = document.getElementById('wards-leaderboard');
            container.innerHTML = data.data.wardStats.map((ward, index) => `
                <div class="leaderboard-item">
                    <div class="leaderboard-rank rank-${index + 1}">${index + 1}</div>
                    <div class="leaderboard-info">
                        <div class="leaderboard-name">Ward ${ward.ward}</div>
                        <div class="leaderboard-category">Municipal Ward</div>
                    </div>
                    <div class="leaderboard-stats">
                        <div class="leaderboard-stat">
                            <div class="leaderboard-stat-value">${ward.total}</div>
                            <div class="leaderboard-stat-label">Total</div>
                        </div>
                        <div class="leaderboard-stat">
                            <div class="leaderboard-stat-value">${ward.resolved}</div>
                            <div class="leaderboard-stat-label">Resolved</div>
                        </div>
                        <div class="leaderboard-stat">
                            <div class="leaderboard-stat-value">${Math.round(ward.resolutionRate)}%</div>
                            <div class="leaderboard-stat-label">Resolution</div>
                        </div>
                    </div>
                </div>
            `).join('');
        }
    } catch (error) {
        console.error('Failed to load ward leaderboard:', error);
    }
}

function switchLeaderboardTab(tab) {
    document.querySelectorAll('.tab-btn').forEach(btn => {
        btn.classList.remove('active');
    });
    document.querySelector(`[data-tab="${tab}"]`).classList.add('active');
    document.querySelectorAll('.tab-panel').forEach(panel => {
        panel.classList.remove('active');
    });
    document.getElementById(`${tab}-tab`).classList.add('active');
}

async function handleReportIssue(e) {
    e.preventDefault();
    
    if (!currentUser) {
        showToast('Please login to report an issue', 'warning');
        return;
    }
    
    const formData = new FormData();
    formData.append('title', document.getElementById('issue-title').value);
    formData.append('description', document.getElementById('issue-description').value);
    formData.append('category', document.getElementById('issue-category').value);
    formData.append('subcategory', document.getElementById('issue-subcategory').value);
    formData.append('location.address', document.getElementById('issue-address').value);
    formData.append('location.ward', document.getElementById('issue-ward').value);
    formData.append('location.coordinates.lat', document.getElementById('issue-lat').value);
    formData.append('location.coordinates.lng', document.getElementById('issue-lng').value);
    const imageInput = document.getElementById('issue-images');
    for (let i = 0; i < imageInput.files.length; i++) {
        formData.append('images', imageInput.files[i]);
    }
    
    try {
        showLoading();
        
        const token = localStorage.getItem('token');
        const response = await fetch(`${API_BASE_URL}/complaints`, {
            method: 'POST',
            headers: {
                'Authorization': `Bearer ${token}`
            },
            body: formData
        });

        let data;
        const contentType = response.headers.get('content-type') || '';
        if (contentType.includes('application/json')) {
            data = await response.json();
        } else {
            const text = await response.text();
            data = { success: false, message: text || 'Unexpected response' };
        }

        if (response.ok && data.success) {
            hideModal('report-modal');
            showToast('Complaint submitted successfully!', 'success');
            if (document.getElementById('complaints').style.display !== 'none') {
                loadComplaints();
            }
        } else {
            const firstError = Array.isArray(data.errors) && data.errors.length > 0 ? data.errors[0].msg : null;
            showToast(firstError || data.message || 'Failed to submit complaint', 'error');
        }
    } catch (error) {
        console.error('Report issue error:', error);
        showToast('Failed to submit complaint. Please try again.', 'error');
    } finally {
        hideLoading();
    }
}

function handleImagePreview(e) {
    const files = e.target.files;
    const preview = document.getElementById('image-preview');
    
    preview.innerHTML = '';
    
    for (let i = 0; i < files.length; i++) {
        const file = files[i];
        if (file.type.startsWith('image/')) {
            const reader = new FileReader();
            reader.onload = function(e) {
                const previewItem = document.createElement('div');
                previewItem.className = 'image-preview-item';
                previewItem.innerHTML = `
                    <img src="${e.target.result}" alt="Preview">
                    <button type="button" class="remove-image" onclick="removeImagePreview(this)">
                        <i class="fas fa-times"></i>
                    </button>
                `;
                preview.appendChild(previewItem);
            };
            reader.readAsDataURL(file);
        }
    }
}

function removeImagePreview(button) {
    button.parentElement.remove();
}

function updateSubcategoryPlaceholder() {
    const select = document.getElementById('issue-category');
    const subInput = document.getElementById('issue-subcategory');
    if (!select || !subInput) return;

    const examples = {
        'Public Works': ['Pothole', 'Streetlight', 'Traffic Signal', 'Footpath'],
        'Sanitation & Waste Management': ['Garbage pile', 'Overflowing bin', 'Drainage blockage'],
        'Water Supply & Sewerage': ['Pipeline leak', 'Low pressure', 'Sewage overflow'],
        'Electricity Board': ['Power outage', 'Open wire', 'Transformer issue'],
        'Public Safety & Parks': ['Fallen tree', 'Broken bench', 'Dark zone'],
        'Health & Environment': ['Mosquito breeding', 'Pollution', 'Stagnant water']
    };

    const cat = select.value || 'Public Works';
    const hint = (examples[cat] || ['Issue']).slice(0, 3).join(', ');
    subInput.placeholder = `e.g., ${hint}`;
}

async function loadAdminDashboard() {
    try {
        showLoading();
        const token = localStorage.getItem('token');
        const response = await fetch(`${API_BASE_URL}/admin/dashboard`, {
            headers: { 'Authorization': `Bearer ${token}` }
        });
        const data = await response.json();

        if (data.success) {
            const d = data.data;
            document.getElementById('admin-total').textContent = d.overview.totalComplaints;
            document.getElementById('admin-users').textContent = d.overview.totalUsers;
            document.getElementById('admin-departments').textContent = d.overview.totalDepartments;
            document.getElementById('admin-sla').textContent = d.overview.slaViolations;

            renderAdminStatusBreakdown(d.breakdowns.status);
            renderAdminRecentActivity(d.recentActivity);
            renderAdminDeptTable(d.departmentPerformance);
        } else {
            showToast(data.message || 'Failed to load admin data', 'error');
        }
    } catch (error) {
        console.error('Admin dashboard error:', error);
        showToast('Failed to load admin dashboard', 'error');
    } finally {
        hideLoading();
    }
}

function renderAdminStatusBreakdown(statusData) {
    const container = document.getElementById('admin-status-breakdown');
    if (!container) return;
    const colors = { new: '#06b6d4', assigned: '#f59e0b', in_progress: '#3b82f6', resolved: '#10b981', verified: '#8b5cf6' };
    container.innerHTML = statusData.map(s => `
        <div class="admin-status-row">
            <span class="admin-status-badge" style="background:${colors[s._id] || '#6b7280'}">${s._id}</span>
            <span class="admin-status-count">${s.count}</span>
        </div>
    `).join('');
}

function renderAdminRecentActivity(activities) {
    const container = document.getElementById('admin-recent-activity');
    if (!container) return;
    container.innerHTML = activities.map(a => `
        <div class="admin-activity-item">
            <div class="admin-activity-id">${a.complaintId}</div>
            <div class="admin-activity-title">${a.title}</div>
            <div class="admin-activity-meta">
                <span class="admin-status-badge-sm status-${a.status}">${a.status}</span>
                <span>${formatDate(a.createdAt)}</span>
            </div>
        </div>
    `).join('');
}

function renderAdminDeptTable(departments) {
    const tbody = document.querySelector('#admin-dept-table tbody');
    if (!tbody) return;
    tbody.innerHTML = departments.map(d => `
        <tr>
            <td>${d.name}</td>
            <td>${d.category}</td>
            <td>${d.totalComplaints}</td>
            <td>${d.resolvedComplaints}</td>
            <td>${d.pendingComplaints}</td>
        </tr>
    `).join('');
}

function showLoading() {
    document.getElementById('loading-spinner').classList.add('active');
}

function hideLoading() {
    document.getElementById('loading-spinner').classList.remove('active');
}

function showToast(message, type = 'info') {
    const container = document.getElementById('toast-container');
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    
    toast.innerHTML = `
        <div class="toast-header">
            <div class="toast-title">${getToastTitle(type)}</div>
            <button class="toast-close" onclick="this.parentElement.parentElement.remove()">&times;</button>
        </div>
        <div class="toast-message">${message}</div>
    `;
    
    container.appendChild(toast);
    setTimeout(() => toast.classList.add('show'), 100);
    setTimeout(() => {
        toast.classList.remove('show');
        setTimeout(() => toast.remove(), 300);
    }, 5000);
}

function getToastTitle(type) {
    switch (type) {
        case 'success': return 'Success';
        case 'error': return 'Error';
        case 'warning': return 'Warning';
        default: return 'Info';
    }
}

function formatDate(dateString) {
    const date = new Date(dateString);
    return date.toLocaleDateString('en-US', {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
    });
}

function getCurrentLocation() {
    return new Promise((resolve, reject) => {
        if (!navigator.geolocation) {
            reject(new Error('Geolocation is not supported'));
            return;
        }
        
        navigator.geolocation.getCurrentPosition(
            (position) => {
                resolve({
                    lat: position.coords.latitude,
                    lng: position.coords.longitude
                });
            },
            (error) => {
                reject(error);
            }
        );
    });
}

document.addEventListener('DOMContentLoaded', function() {
    const latInput = document.getElementById('issue-lat');
    const lngInput = document.getElementById('issue-lng');
    if (latInput && lngInput) {
        [latInput, lngInput].forEach(input => {
            input.addEventListener('click', async function() {
                try {
                    const location = await getCurrentLocation();
                    latInput.value = location.lat.toFixed(6);
                    lngInput.value = location.lng.toFixed(6);
                    showToast('Location auto-filled from your device', 'success');
                } catch (error) {
                    showToast('Could not get your location. Please enter manually.', 'warning');
                }
            });
        });
    }
});

// Close modals when clicking outside
document.addEventListener('click', function(e) {
    if (e.target.classList.contains('modal')) {
        hideModal(e.target.id);
    }
});

// Close mobile menu when clicking on a link
document.querySelectorAll('.nav-link').forEach(link => {
    link.addEventListener('click', () => {
        const navMenu = document.getElementById('nav-menu');
        const navToggle = document.getElementById('nav-toggle');
        navMenu.classList.remove('active');
        navToggle.classList.remove('active');
    });
});
