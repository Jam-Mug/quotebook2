const $ = id => document.getElementById(id);
const card = $("quoteCard"), next = $("nextBtn");
let category = null, last = null, request = 0, busy = false;
function render(q) {
  $("quoteText").textContent = q ? `«${q.text}»` : "Здесь пока нет цитат. Станьте первым!";
  $("quoteAuthor").textContent = q ? q.author : "Цитатник";
  $("authorPhoto").textContent = q ? q.author.charAt(0) : "?";
}
function animate(cls) {
  return new Promise(resolve => {
    card.classList.add(cls);
    const done = () => { clearTimeout(timer); card.removeEventListener("animationend", done); card.classList.remove(cls); resolve(); };
    const timer = setTimeout(done, 500);
    card.addEventListener("animationend", done, {once:true});
  });
}
async function showQuote(animated=false) {
  if (busy || !category) return;
  busy = true; next.disabled = true;
  const current = ++request;
  try {
    const params = new URLSearchParams({category});
    if (last !== null) params.set("exclude", last);
    const response = await fetch(`/api/quotes/random?${params}`);
    if (!response.ok) throw new Error("API error");
    const q = await response.json();
    if (animated) await animate("slide-out-left");
    if (current !== request) return;
    render(q); last = q ? q.id : null;
    if (animated) await animate("slide-in-right");
  } catch(e) {
    $("quoteText").textContent = "Не удалось получить цитату. Попробуйте ещё раз.";
    $("quoteAuthor").textContent = ""; $("authorPhoto").textContent = "!";
  } finally { busy = false; next.disabled = false; }
}
document.querySelectorAll(".categories button").forEach(btn => btn.addEventListener("click", () => {
  if (busy) return;
  document.querySelectorAll(".categories button").forEach(b => b.classList.remove("active"));
  btn.classList.add("active"); category = btn.dataset.cat; last = null;
  $("slogan").style.display = "none"; card.classList.add("active"); next.style.display = "block";
  showQuote();
}));
next.addEventListener("click", () => showQuote(true));

// Регистрация, вход и личный кабинет.
let token = sessionStorage.getItem("quotebook_token") || "";
let loginMode = false;
let authBusy = false;
async function api(path, method="GET", data) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (data !== undefined) headers["Content-Type"] = "application/json";
  const response = await fetch(`/api/auth/${path}`, {method, headers, ...(data === undefined ? {} : {body:JSON.stringify(data)})});
  const result = await response.json();
  if (!response.ok) {
    const error = new Error(typeof result.detail === "string" ? result.detail : "Проверьте введённые данные.");
    error.status = response.status;
    throw error;
  }
  return result;
}
function saveToken(value) {
  token = value;
  if (value) sessionStorage.setItem("quotebook_token", value);
  else sessionStorage.removeItem("quotebook_token");
}
function showAuth(login=false) {
  loginMode = login;
  $("regForm").hidden = login;
  $("loginForm").hidden = !login;
  $("authTitle").textContent = login ? "Вход" : "Регистрация";
  $("switchAuth").textContent = login ? "Нет аккаунта? Зарегистрироваться" : "Уже есть аккаунт? Войти";
  $("authError").textContent = "";
  $("regModal").classList.add("active");
}
function closeAuth() { $("regModal").classList.remove("active"); }
function showProfile(user) {
  closeAuth();
  $("profileName").textContent = `${user.name} ${user.surname}`;
  $("profileEmail").textContent = user.email;
  $("profileError").textContent = "";
  $("sidePanel").hidden = false;
  $("overlayDim").hidden = false;
}
function closeProfile() { $("sidePanel").hidden = true; $("overlayDim").hidden = true; }
$("ambassarBtn").addEventListener("click", async () => {
  if (authBusy) return;
  if (!token) return showAuth();
  authBusy = true;
  try { showProfile(await api("me")); }
  catch (error) {
    if (error.status === 401 || error.status === 403) { saveToken(""); showAuth(true); }
    else { showAuth(true); $("authError").textContent = "Не удалось получить профиль. Попробуйте ещё раз."; }
  } finally { authBusy = false; }
});
$("closeRegModal").addEventListener("click", closeAuth);
$("switchAuth").addEventListener("click", () => { if (!authBusy) showAuth(!loginMode); });
async function submitAuth(event, login) {
  event.preventDefault();
  if (authBusy) return;
  authBusy = true;
  const form = event.currentTarget;
  const button = form.querySelector('button[type="submit"]');
  button.disabled = true;
  $("authError").textContent = "";
  const data = login ? {email:$("loginEmail").value, password:$("loginPassword").value} : {email:$("regEmail").value, name:$("regName").value.trim(), surname:$("regSurname").value.trim(), password:$("regPassword").value};
  try {
    const result = await api(login ? "login" : "register", "POST", data);
    saveToken(result.access_token);
    form.reset();
    showProfile(result.user);
  } catch (error) { $("authError").textContent = error.status ? error.message : "Нет связи с сервером. Попробуйте ещё раз."; }
  finally { authBusy = false; button.disabled = false; }
}
$("regForm").addEventListener("submit", e => submitAuth(e, false));
$("loginForm").addEventListener("submit", e => submitAuth(e, true));
$("closePanel").addEventListener("click", closeProfile);
$("overlayDim").addEventListener("click", closeProfile);
$("logoutBtn").addEventListener("click", async () => {
  if (authBusy) return;
  authBusy = true;
  try { await api("logout", "POST"); saveToken(""); closeProfile(); }
  catch (error) {
    if (error.status === 401 || error.status === 403) { saveToken(""); closeProfile(); }
    else $("profileError").textContent = "Не удалось выйти. Попробуйте ещё раз.";
  } finally { authBusy = false; }
});


// Удаление собственного аккаунта.
$("deleteAccountBtn").addEventListener("click", async () => {
  if (authBusy) return;
  if (!window.confirm("Удалить аккаунт навсегда? Восстановить его будет невозможно.")) return;
  authBusy = true;
  $("deleteAccountBtn").disabled = true;
  $("profileError").textContent = "";
  try {
    await api("me", "DELETE");
    saveToken("");
    closeProfile();
    $("profileName").textContent = "";
    $("profileEmail").textContent = "";
    window.alert("Аккаунт удалён.");
  } catch (error) {
    if (error.status === 401 || error.status === 403) {
      saveToken(""); closeProfile(); showAuth(true);
      $("authError").textContent = "Сеанс завершён. Войдите снова.";
    } else {
      $("profileError").textContent = "Не удалось удалить аккаунт. Попробуйте ещё раз.";
    }
  } finally { authBusy = false; $("deleteAccountBtn").disabled = false; }
});
