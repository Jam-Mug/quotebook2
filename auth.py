import hashlib
import hmac
import json
import secrets
from pathlib import Path
from threading import Lock
from uuid import uuid4
from fastapi import APIRouter, HTTPException, Depends
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from pydantic import BaseModel, Field, EmailStr

router = APIRouter(prefix='/api/auth', tags=['Пользователи'])
FILE = Path(__file__).with_name('users.json')
lock = Lock()
sessions = {}
bearer = HTTPBearer(auto_error=False)

class Registration(BaseModel):
    email: EmailStr
    name: str = Field(min_length=1, max_length=80)
    surname: str = Field(min_length=1, max_length=80)
    password: str = Field(min_length=8, max_length=128)

class Login(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=128)

def read_users():
    return json.loads(FILE.read_text(encoding='utf-8')) if FILE.exists() else []

def save_users(users):
    temp = FILE.with_suffix('.tmp')
    temp.write_text(json.dumps(users, ensure_ascii=False, indent=2), encoding='utf-8')
    temp.replace(FILE)

def password_hash(password, salt):
    return hashlib.pbkdf2_hmac('sha256', password.encode(), bytes.fromhex(salt), 600000).hex()

def public(user):
    return {key: user[key] for key in ('id', 'email', 'name', 'surname')}

def token_for(user):
    token = secrets.token_urlsafe(32)
    sessions[token] = user['id']
    return {'access_token': token, 'token_type': 'bearer', 'user': public(user)}

@router.post('/register', status_code=201)
def register(data: Registration):
    email = str(data.email).lower()
    if not data.name.strip() or not data.surname.strip():
        raise HTTPException(422, 'Укажите имя и фамилию')
    with lock:
        users = read_users()
        if any(u['email'] == email for u in users):
            raise HTTPException(409, 'Email уже зарегистрирован')
        salt = secrets.token_hex(16)
        user = {'id': str(uuid4()), 'email': email, 'name': data.name.strip(), 'surname': data.surname.strip(), 'salt': salt, 'password_hash': password_hash(data.password, salt)}
        users.append(user)
        save_users(users)
        return token_for(user)

@router.post('/login')
def login(data: Login):
    with lock:
        user = next((u for u in read_users() if u['email'] == str(data.email).lower()), None)
        if not user or not hmac.compare_digest(user['password_hash'], password_hash(data.password, user['salt'])):
            raise HTTPException(401, 'Неверный email или пароль')
        return token_for(user)

@router.get('/me')
def me(credentials: HTTPAuthorizationCredentials | None = Depends(bearer)):
    with lock:
        uid = sessions.get(credentials.credentials) if credentials else None
        user = next((u for u in read_users() if u['id'] == uid), None)
        if not user:
            raise HTTPException(401, 'Необходимо войти в аккаунт')
        return public(user)

@router.post('/logout')
def logout(credentials: HTTPAuthorizationCredentials | None = Depends(bearer)):
    with lock:
        if credentials:
            sessions.pop(credentials.credentials, None)
    return {'message': 'Выход выполнен'}


@router.delete('/me')
def delete_account(credentials: HTTPAuthorizationCredentials | None = Depends(bearer)):
    with lock:
        uid = sessions.get(credentials.credentials) if credentials else None
        users = read_users()
        if not uid or not any(u['id'] == uid for u in users):
            raise HTTPException(401, 'Необходимо войти в аккаунт')
        save_users([u for u in users if u['id'] != uid])
        for token in list(sessions):
            if sessions[token] == uid:
                del sessions[token]
    return {'message': 'Аккаунт удалён'}
