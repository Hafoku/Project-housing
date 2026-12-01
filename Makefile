# Бэкенд: Django на :8080 (HTTP + WebSocket). Фронт: Angular на :4200, проксирует /api и /ws на :8080.
.PHONY: dev install back front seed reset test lint build

dev:
	./dev.sh


install:
	uv sync --all-groups
	uv run manage.py migrate
	cd frontend && npm install

back:
	uv run manage.py runserver 8080

front:
	cd frontend && npm start

seed:
	uv run manage.py seed_demo

reset:
	uv run manage.py seed_demo --reset

test:
	uv run pytest

lint:
	uv run ruff check . && uv run ruff format --check apps core tests

build:
	cd frontend && npx ng build
