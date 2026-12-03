// ==================== TAILWIND CONFIG (custom 'civic' palette) ====================
tailwind.config = {
    theme: {
        extend: {
            fontFamily: {
                sans: ['Inter', 'sans-serif'],
            },
            colors: {
                civic: {
                    50: '#f0fdfa',
                    100: '#ccfbf1',
                    200: '#99f6e4',
                    300: '#5eead4',
                    400: '#2dd4bf',
                    500: '#14b8a6',
                    600: '#0d9488',
                    700: '#0f766e',
                    800: '#115e59',
                    900: '#134e4a',
                }
            }
        }
    }
}

// ==================== APPLICATION LOGIC ====================
const db = window.supabase.createClient('https://erxzcwxfnktzscoiobcm.supabase.co', 'sb_publishable_rT6LBzGM_d1TVXDS97Ih6A__QwTBGEX');
const NOTIF_PREF_KEY = 'snapfix_toast_pref_v1';
let categories = [];
let submitting = false;

// Application State
let reports = [];
let currentUploadedImage = '';
let residentFilter = 'ALL';
let isAdminLoggedIn = false;
let notificationsEnabled = true;



// Safely escape HTML characters
function escapeHTML(str) {
    if (!str) return '';
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

async function loadReports() {
    const {data,error} = await db.from('reports').select('*,categories(name)').order('created_at',{ascending:false}).limit(1000);
    if(error) { showToast('Unable to load reports: '+error.message,'error'); return false; }
    reports = data.map(r=>({id:r.id, category:r.categories.name, location:r.location, description:r.description, reporter:r.reporter_name, photo:db.storage.from('report-photos').getPublicUrl(r.photo_path).data.publicUrl, photoPath:r.photo_path, status:r.status, adminRemarks:r.admin_remarks, createdAt:new Date(r.created_at).toLocaleString('en-PH',{timeZone:'Asia/Manila'})}));
    updateBadgesAndStats();
    return true;
}
async function loadCategories(){
    const {data,error}=await db.from('categories').select('id,name');
    if(error) {showToast('Unable to load categories: '+error.message,'error'); return;}
    categories=data;
}

// ==================== SETTINGS & AUTHENTICATION LOGIC ====================

async function checkAdmin(user) {
    if(!user) return false;
    const {data,error}=await db.from('admins').select('user_id').eq('user_id',user.id).maybeSingle();
    return !error && !!data;
}
async function loadAuthAndPrefs() {
    try { const pref=localStorage.getItem(NOTIF_PREF_KEY); if(pref!==null) notificationsEnabled=pref==='true'; } catch(e) {}
    const {data}=await db.auth.getUser();
    isAdminLoggedIn=await checkAdmin(data?.user);
    document.getElementById('pref-notifications').checked=notificationsEnabled;
    syncAuthUI();
}

function toggleNotificationPref() {
    const prefCheckbox = document.getElementById('pref-notifications');
    notificationsEnabled = prefCheckbox.checked;
    try {
        localStorage.setItem(NOTIF_PREF_KEY, String(notificationsEnabled));
    } catch (e) {}
    if (notificationsEnabled) {
        showToast('Toast notifications enabled.', 'info');
    }
}

function toggleSettingsMenu(event) {
    if (event) event.stopPropagation();
    const menu = document.getElementById('settings-menu');
    menu.classList.toggle('hidden');
}

function closeSettingsMenu() {
    const menu = document.getElementById('settings-menu');
    if (menu && !menu.classList.contains('hidden')) {
        menu.classList.add('hidden');
    }
}

function syncAuthUI() {
    const adminActiveBar = document.getElementById('admin-active-bar');
    const residentOnlyPill = document.getElementById('resident-only-pill');
    const adminModeDot = document.getElementById('admin-mode-dot');
    const adminActiveBadge = document.getElementById('admin-active-badge');
    const settingsRoleLabel = document.getElementById('settings-role-label');
    const loggedOutActions = document.getElementById('settings-logged-out-actions');
    const loggedInActions = document.getElementById('settings-logged-in-actions');

    if (isAdminLoggedIn) {
        adminActiveBar.classList.remove('hidden');
        adminActiveBar.classList.add('flex');
        residentOnlyPill.classList.add('hidden');
        residentOnlyPill.classList.remove('sm:flex');

        adminModeDot.classList.remove('hidden');
        adminActiveBadge.classList.remove('hidden');
        settingsRoleLabel.textContent = 'Barangay Official (Logged In)';

        loggedOutActions.classList.add('hidden');
        loggedInActions.classList.remove('hidden');
    } else {
        adminActiveBar.classList.add('hidden');
        adminActiveBar.classList.remove('flex');
        residentOnlyPill.classList.remove('hidden');
        residentOnlyPill.classList.add('sm:flex');

        adminModeDot.classList.add('hidden');
        adminActiveBadge.classList.add('hidden');
        settingsRoleLabel.textContent = 'Public Resident Access';

        loggedOutActions.classList.remove('hidden');
        loggedInActions.classList.add('hidden');
    }
}

function openAdminLoginModal() {
    closeSettingsMenu();
    document.getElementById('login-error-box').classList.add('hidden');
    document.getElementById('admin-login-form').reset();
    const passInput = document.getElementById('admin-password');
    passInput.type = 'password';
    document.getElementById('password-eye-icon').className = 'fa-solid fa-eye';

    const modal = document.getElementById('admin-login-modal');
    modal.classList.remove('hidden');
    modal.classList.add('flex');
    setTimeout(() => document.getElementById('admin-username').focus(), 50);
}

function closeAdminLoginModal() {
    const modal = document.getElementById('admin-login-modal');
    modal.classList.add('hidden');
    modal.classList.remove('flex');
}

function togglePasswordVisibility() {
    const passInput = document.getElementById('admin-password');
    const eyeIcon = document.getElementById('password-eye-icon');
    if (passInput.type === 'password') {
        passInput.type = 'text';
        eyeIcon.className = 'fa-solid fa-eye-slash';
    } else {
        passInput.type = 'password';
        eyeIcon.className = 'fa-solid fa-eye';
    }
}

async function handleAdminLogin(event) {
    event.preventDefault();
    const errorBox=document.getElementById('login-error-box');
    const btn=event.target.querySelector('[type=submit]'); btn.disabled=true;
    try {
        const {data,error}=await db.auth.signInWithPassword({email:document.getElementById('admin-username').value.trim(),password:document.getElementById('admin-password').value});
        if(error) throw error;
        if(!await checkAdmin(data.user)){await db.auth.signOut(); throw new Error('This account is not an authorized barangay administrator.');}
        isAdminLoggedIn=true; errorBox.classList.add('hidden'); closeAdminLoginModal(); syncAuthUI(); await loadReports(); switchView('admin'); showToast('Welcome, Barangay Official!','success');
    } catch(e){document.getElementById('login-error-text').textContent=e.message; errorBox.classList.remove('hidden');} finally {btn.disabled=false;}
}
async function handleAdminLogout(){
    const {error}=await db.auth.signOut();
    if(error){showToast(error.message,'error');return;}
    isAdminLoggedIn=false; closeSettingsMenu(); syncAuthUI(); switchView('resident'); showToast('Logged out.','info');
}

// Switch between Resident Portal and Barangay Admin Dashboard (Guarded)
function switchView(view) {
    const residentSec = document.getElementById('resident-section') || document.querySelector('[data-view="resident"]');
    const adminSec = document.getElementById('admin-section') || document.querySelector('[data-view="admin"]');
    const btnResident = document.getElementById('btn-resident-view');
    const btnAdmin = document.getElementById('btn-admin-view');

    if (view === 'admin') {
        if (!isAdminLoggedIn) {
            openAdminLoginModal();
            showToast('Admin authentication required to view the dashboard.', 'warning');
            return;
        }

        if (residentSec) residentSec.classList.add('hidden');
        if (adminSec) adminSec.classList.remove('hidden');

        if (btnAdmin) {
            btnAdmin.className = 'px-3.5 py-1.5 rounded-xl text-xs sm:text-sm font-semibold transition-all duration-200 flex items-center gap-1.5 bg-white text-civic-800 shadow-sm';
        }
        if (btnResident) {
            btnResident.className = 'px-3.5 py-1.5 rounded-xl text-xs sm:text-sm font-semibold transition-all duration-200 flex items-center gap-1.5 text-slate-600 hover:text-slate-900';
        }
        renderAdminDashboard();
    } else {
        if (residentSec) residentSec.classList.remove('hidden');
        if (adminSec) adminSec.classList.add('hidden');
        
        if (btnResident) {
            btnResident.className = 'px-3.5 py-1.5 rounded-xl text-xs sm:text-sm font-semibold transition-all duration-200 flex items-center gap-1.5 bg-white text-civic-800 shadow-sm';
        }
        if (btnAdmin) {
            btnAdmin.className = 'px-3.5 py-1.5 rounded-xl text-xs sm:text-sm font-semibold transition-all duration-200 flex items-center gap-1.5 text-slate-600 hover:text-slate-900';
        }
        renderResidentFeed();
    }
}

// Handle Photo File Selection & Compression
function handlePhotoUpload(event) {
    const file = event.target.files && event.target.files[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = function(e) {
        const img = new Image();
        img.onload = function() {
            const canvas = document.createElement('canvas');
            const maxDim = 900;
            let width = img.width;
            let height = img.height;

            if (width > maxDim || height > maxDim) {
                if (width > height) {
                    height = Math.round((height * maxDim) / width);
                    width = maxDim;
                } else {
                    width = Math.round((width * maxDim) / height);
                    height = maxDim;
                }
            }

            canvas.width = width;
            canvas.height = height;
            const ctx = canvas.getContext('2d');
            ctx.drawImage(img, 0, 0, width, height);

            currentUploadedImage = canvas.toDataURL('image/jpeg', 0.82);
            showPhotoPreview(currentUploadedImage);
        };
        img.src = e.target.result;
    };
    reader.readAsDataURL(file);
}



function showPhotoPreview(dataUrl) {
    const placeholder = document.getElementById('upload-placeholder');
    const previewContainer = document.getElementById('preview-container');
    const previewImg = document.getElementById('photo-preview');

    if (previewImg) previewImg.src = dataUrl;
    if (placeholder) placeholder.classList.add('hidden');
    if (previewContainer) previewContainer.classList.remove('hidden');
}

function clearPhotoPreview(event) {
    if (event) event.stopPropagation();
    currentUploadedImage = '';
    const fileInput = document.getElementById('photo-input');
    const placeholder = document.getElementById('upload-placeholder');
    const previewContainer = document.getElementById('preview-container');

    if (fileInput) fileInput.value = '';
    if (previewContainer) previewContainer.classList.add('hidden');
    if (placeholder) placeholder.classList.remove('hidden');
}

// Submit Resident Report
async function handleReportSubmit(event){
    event.preventDefault(); if(submitting)return;
    if(!currentUploadedImage){showToast('Please upload a photo first.','warning');return;}
    const category=categories.find(c=>c.name===document.getElementById('issue-category').value);
    if(!category){showToast('Category unavailable. Reload the page.','error');return;}
    if(!confirm('This report, location, photo and any name you provide will be publicly visible. Do not include private information or identifiable people without permission. Continue?'))return;
    submitting=true; const btn=event.target.querySelector('[type=submit]'); btn.disabled=true;
    try{
        const path=crypto.randomUUID()+'.jpg';
        const blob=await (await fetch(currentUploadedImage)).blob();
        if(blob.type!=='image/jpeg'||blob.size>2097152)throw new Error('Photo must be JPEG and under 2 MB.');
        const upload=await db.storage.from('report-photos').upload(path,blob,{contentType:'image/jpeg',upsert:false}); if(upload.error)throw upload.error;
        const {error}=await db.from('reports').insert({category_id:category.id,location:document.getElementById('issue-location').value.trim(),description:document.getElementById('issue-description').value.trim(),reporter_name:document.getElementById('reporter-name').value.trim()||'Anonymous Resident',photo_path:path});
        if(error)throw error;
        event.target.reset();clearPhotoPreview(); if(await loadReports())renderResidentFeed();showToast('Report submitted successfully.','success');
    }catch(e){showToast(e.message,'error');}finally{submitting=false;btn.disabled=false;}
}

// Filter Resident Feed
function setResidentFilter(filter) {
    residentFilter = filter;
    document.querySelectorAll('.res-filter-btn').forEach(btn => {
        if (btn.dataset.filter === filter) {
            btn.className = 'res-filter-btn px-3.5 py-1.5 rounded-full text-xs font-semibold bg-civic-700 text-white shadow-sm transition';
        } else {
            btn.className = 'res-filter-btn px-3.5 py-1.5 rounded-full text-xs font-semibold bg-slate-100 text-slate-600 hover:bg-slate-200 transition';
        }
    });
    renderResidentFeed();
}

function getStatusBadgeHTML(status) {
    if (status === 'Resolved') {
        return '<span class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800 border border-emerald-200"><i class="fa-solid fa-circle-check"></i> Resolved</span>';
    }
    if (status === 'In Progress') {
        return '<span class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-blue-100 text-blue-800 border border-blue-200"><i class="fa-solid fa-person-digging"></i> In Progress</span>';
    }
    return '<span class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-amber-100 text-amber-800 border border-amber-200"><i class="fa-solid fa-clock"></i> Pending</span>';
}

// Open Image Lightbox by Report ID
function openImageModalById(reportId) {
    const report = reports.find(r => r.id === reportId);
    if (!report) return;
    const modal = document.getElementById('image-modal');
    document.getElementById('modal-img').src = report.photo;
    document.getElementById('modal-title').textContent = report.category + ' (' + report.id + ')';
    document.getElementById('modal-subtitle').textContent = report.location + ' • Reported by ' + report.reporter;
    modal.classList.remove('hidden');
    modal.classList.add('flex');
}

function closeImageModal() {
    const modal = document.getElementById('image-modal');
    modal.classList.add('hidden');
    modal.classList.remove('flex');
}

// Render Resident Community Feed
function renderResidentFeed() {
    const container = document.getElementById('resident-feed-list');
    if (!container) return;

    const filtered = residentFilter === 'ALL'
        ? reports
        : reports.filter(r => r.status === residentFilter);

    if (filtered.length === 0) {
        container.innerHTML = `
            <div class="bg-white rounded-3xl border border-slate-200 p-10 text-center">
                <div class="w-14 h-14 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center text-2xl mx-auto mb-3">
                    <i class="fa-solid fa-folder-open"></i>
                </div>
                <h4 class="font-bold text-slate-800">No reports found</h4>
                <p class="text-sm text-slate-500 mt-1">There are currently no reports matching this status filter.</p>
            </div>
        `;
        return;
    }

    container.innerHTML = filtered.map(report => `
        <article class="bg-white rounded-3xl shadow-sm border border-slate-200/80 overflow-hidden transition hover:shadow-md">
            <div class="grid grid-cols-1 md:grid-cols-12">
                <div onclick="openImageModalById('${escapeHTML(report.id)}')" class="md:col-span-5 relative group cursor-pointer bg-slate-900 min-h-[210px]">
                    <img src="${escapeHTML(report.photo)}" alt="${escapeHTML(report.category)}" class="w-full h-full max-h-64 md:max-h-full object-cover group-hover:opacity-90 transition">
                    <div class="absolute bottom-3 right-3 px-2.5 py-1 rounded-lg bg-slate-950/75 text-white text-[11px] font-medium backdrop-blur-sm">
                        <i class="fa-solid fa-magnifying-glass-plus mr-1"></i> Zoom
                    </div>
                </div>
                <div class="md:col-span-7 p-5 sm:p-6 flex flex-col justify-between space-y-4">
                    <div>
                        <div class="flex flex-wrap items-center justify-between gap-2 mb-2">
                            <span class="text-xs font-bold uppercase tracking-wider text-civic-700 bg-civic-50 px-2.5 py-1 rounded-lg border border-civic-200/60">
                                ${escapeHTML(report.category)}
                            </span>
                            ${getStatusBadgeHTML(report.status)}
                        </div>
                        <h4 class="font-bold text-slate-900 text-base flex items-center gap-1.5 mt-2">
                            <i class="fa-solid fa-location-dot text-red-500 text-sm"></i>
                            <span>${escapeHTML(report.location)}</span>
                        </h4>
                        <p class="text-sm text-slate-600 mt-2 leading-relaxed">${escapeHTML(report.description)}</p>
                    </div>

                    ${report.adminRemarks ? `
                        <div class="rounded-2xl bg-civic-50/90 border border-civic-200 p-3.5">
                            <p class="text-xs font-bold text-civic-900 flex items-center gap-1.5">
                                <i class="fa-solid fa-shield-halved text-civic-700"></i> Official Barangay Response:
                            </p>
                            <p class="text-xs sm:text-sm text-civic-800 mt-1">${escapeHTML(report.adminRemarks)}</p>
                        </div>
                    ` : ''}

                    <div class="pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
                        <span><i class="fa-solid fa-user mr-1 text-slate-400"></i> ${escapeHTML(report.reporter)}</span>
                        <span>${escapeHTML(report.id)} • ${escapeHTML(report.createdAt)}</span>
                    </div>
                </div>
            </div>
        </article>
    `).join('');
}

// Render Admin Dashboard
function renderAdminDashboard() {
    const container = document.getElementById('admin-reports-list');
    if (!container) return;

    const statusFilterEl = document.getElementById('admin-status-filter');
    const categoryFilterEl = document.getElementById('admin-category-filter');
    const statusFilter = statusFilterEl ? statusFilterEl.value : 'ALL';
    const categoryFilter = categoryFilterEl ? categoryFilterEl.value : 'ALL';

    const filtered = reports.filter(r => {
        const matchStatus = statusFilter === 'ALL' || r.status === statusFilter;
        const matchCat = categoryFilter === 'ALL' || r.category === categoryFilter;
        return matchStatus && matchCat;
    });

    if (filtered.length === 0) {
        container.innerHTML = `
            <div class="bg-white rounded-3xl border border-slate-200 p-10 text-center">
                <h4 class="font-bold text-slate-800">No matching complaints</h4>
                <p class="text-sm text-slate-500 mt-1">Adjust your status or category filters to view other reports.</p>
            </div>
        `;
        return;
    }

    container.innerHTML = filtered.map(report => `
        <div class="bg-white rounded-3xl shadow-sm border border-slate-200/90 overflow-hidden">
            <div class="grid grid-cols-1 lg:grid-cols-12">
                <div onclick="openImageModalById('${escapeHTML(report.id)}')" class="lg:col-span-4 relative group cursor-pointer bg-slate-900 min-h-[230px]">
                    <img src="${escapeHTML(report.photo)}" alt="${escapeHTML(report.category)}" class="w-full h-full max-h-72 lg:max-h-full object-cover group-hover:opacity-90 transition">
                    <span class="absolute top-3 left-3 px-2.5 py-1 rounded-lg bg-slate-950/75 text-white text-xs font-bold backdrop-blur-sm">
                        ${escapeHTML(report.id)}
                    </span>
                    <div class="absolute bottom-3 right-3 px-2.5 py-1 rounded-lg bg-slate-950/75 text-white text-xs font-medium backdrop-blur-sm">
                        <i class="fa-solid fa-expand mr-1"></i> Inspect Photo
                    </div>
                </div>

                <div class="lg:col-span-8 p-5 sm:p-6 flex flex-col justify-between gap-4">
                    <div>
                        <div class="flex flex-wrap items-center justify-between gap-2">
                            <span class="text-xs font-bold uppercase tracking-wider text-civic-700 bg-civic-50 px-3 py-1 rounded-lg border border-civic-200">
                                ${escapeHTML(report.category)}
                            </span>
                            ${getStatusBadgeHTML(report.status)}
                        </div>
                        <h4 class="font-extrabold text-slate-900 text-lg mt-2.5 flex items-center gap-2">
                            <i class="fa-solid fa-location-dot text-red-500"></i>
                            <span>${escapeHTML(report.location)}</span>
                        </h4>
                        <p class="text-sm text-slate-600 mt-1.5 leading-relaxed">${escapeHTML(report.description)}</p>
                        <p class="text-xs text-slate-400 mt-2">
                            Submitted by <strong class="text-slate-600">${escapeHTML(report.reporter)}</strong> • ${escapeHTML(report.createdAt)}
                        </p>
                    </div>

                    <!-- Admin Official Action Controls -->
                    <div class="bg-slate-50 rounded-2xl p-4 border border-slate-200/80 space-y-3">
                        <div class="grid grid-cols-1 sm:grid-cols-12 gap-3">
                            <div class="sm:col-span-4">
                                <label class="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">Update Status</label>
                                <select id="status-select-${escapeHTML(report.id)}" class="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-800 outline-none focus:border-civic-600">
                                    <option value="Pending" ${report.status === 'Pending' ? 'selected' : ''}>Pending</option>
                                    <option value="In Progress" ${report.status === 'In Progress' ? 'selected' : ''}>In Progress</option>
                                    <option value="Resolved" ${report.status === 'Resolved' ? 'selected' : ''}>Resolved</option>
                                </select>
                            </div>
                            <div class="sm:col-span-8">
                                <label class="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">Official Barangay Action / Remarks</label>
                                <input type="text" id="remarks-input-${escapeHTML(report.id)}" value="${escapeHTML(report.adminRemarks)}" placeholder="e.g., Dispatched cleanup crew to clear drainage..." class="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800 outline-none focus:border-civic-600">
                            </div>
                        </div>
                        <div class="flex flex-wrap items-center justify-end gap-2 pt-1">
                            <button type="button" onclick="deleteReport('${escapeHTML(report.id)}')" class="px-3 py-2 rounded-xl bg-red-50 hover:bg-red-100 text-red-700 text-xs font-bold transition flex items-center gap-1.5">
                                <i class="fa-solid fa-trash-can"></i> Delete
                            </button>
                            <button type="button" onclick="updateReportAction('${escapeHTML(report.id)}')" class="px-4 py-2 rounded-xl bg-civic-700 hover:bg-civic-800 text-white text-xs font-bold shadow-sm transition flex items-center gap-1.5">
                                <i class="fa-solid fa-floppy-disk"></i> Save Official Update
                            </button>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    `).join('');
}

async function updateReportAction(reportId){
    if(!isAdminLoggedIn)return;
    const {data,error}=await db.from('reports').update({status:document.getElementById('status-select-'+reportId).value,admin_remarks:document.getElementById('remarks-input-'+reportId).value.trim()}).eq('id',reportId).select('id').maybeSingle();
    if(error||!data){showToast(error?.message||'Update not authorized.','error');return;}
    await loadReports();renderAdminDashboard();showToast('Official update saved.','success');
}
async function deleteReport(reportId){
    if(!isAdminLoggedIn||!confirm('Permanently delete this report?'))return;
    const report=reports.find(r=>r.id===reportId);if(!report)return;
    const {data,error}=await db.from('reports').delete().eq('id',reportId).select('id').maybeSingle();
    if(error||!data){showToast(error?.message||'Delete not authorized.','error');return;}
    const result=await db.storage.from('report-photos').remove([report.photoPath]);
    await loadReports();renderAdminDashboard();showToast(result.error?'Report deleted; photo cleanup failed.':'Report deleted.',result.error?'warning':'success');
}

function updateBadgesAndStats() {
    const total = reports.length;
    const pending = reports.filter(r => r.status === 'Pending').length;
    const progress = reports.filter(r => r.status === 'In Progress').length;
    const resolved = reports.filter(r => r.status === 'Resolved').length;

    const badge = document.getElementById('pending-badge');
    if (badge) badge.textContent = pending;

    const statTotal = document.getElementById('stat-total');
    const statPending = document.getElementById('stat-pending');
    const statProgress = document.getElementById('stat-progress');
    const statResolved = document.getElementById('stat-resolved');

    if (statTotal) statTotal.textContent = total;
    if (statPending) statPending.textContent = pending;
    if (statProgress) statProgress.textContent = progress;
    if (statResolved) statResolved.textContent = resolved;
}

// Toast Notification Helper
let toastTimeout;
function showToast(message, type = 'success') {
    if (!notificationsEnabled && type === 'info') return;

    const toast = document.getElementById('toast');
    const toastMsg = document.getElementById('toast-message');
    const toastIcon = document.getElementById('toast-icon');
    if (!toast || !toastMsg || !toastIcon) return;

    toastMsg.textContent = message;

    if (type === 'error' || type === 'warning') {
        toastIcon.className = 'fa-solid fa-circle-exclamation text-amber-400';
    } else if (type === 'info') {
        toastIcon.className = 'fa-solid fa-circle-info text-sky-400';
    } else {
        toastIcon.className = 'fa-solid fa-circle-check text-emerald-400';
    }

    toast.classList.remove('hidden');
    toast.classList.add('flex');

    clearTimeout(toastTimeout);
    toastTimeout = setTimeout(() => {
        toast.classList.add('hidden');
        toast.classList.remove('flex');
    }, 3400);
}

// Close Settings dropdown when clicking outside
document.addEventListener('click', (event) => {
    const wrapper = document.getElementById('settings-dropdown-wrapper');
    if (wrapper && !wrapper.contains(event.target)) {
        closeSettingsMenu();
    }
});

// Initialize App on Load
window.addEventListener('DOMContentLoaded',async()=>{
    await loadCategories(); await loadAuthAndPrefs(); await loadReports();
    switchView(isAdminLoggedIn?'admin':'resident');
    setInterval(async()=>{if(document.getElementById('admin-section').classList.contains('hidden') && await loadReports())renderResidentFeed();},15000);
});
