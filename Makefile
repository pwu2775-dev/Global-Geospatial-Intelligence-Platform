.PHONY: help dev up down build logs shell ps test check check-backend check-frontend lint format clean destroy-data clean-all

# Default target
help:
	@echo "GGIP - Global Geospatial Intelligence Platform"
	@echo ""
	@echo "Usage: make [target]"
	@echo ""
	@echo "Development:"
	@echo "  dev            Start all services in development mode"
	@echo "  dev-down       Stop all services"
	@echo "  dev-build      Build all images"
	@echo "  dev-restart    Restart all services"
	@echo ""
	@echo "Operations:"
	@echo "  logs           View all logs"
	@echo "  logs-backend   View backend logs"
	@echo "  logs-frontend  View frontend logs"
	@echo "  ps             List running services"
	@echo "  shell-backend  Open a shell in backend container"
	@echo "  shell-db       Open a shell in postgres container"
	@echo "  db-connect     Connect to PostgreSQL CLI"
	@echo ""
	@echo "Testing & Quality:"
	@echo "  check          Run the full local gate (no Docker required)"
	@echo "  check-backend  ruff + pytest"
	@echo "  check-frontend typecheck + vitest + build + bundle budget"
	@echo "  test           Run backend tests inside the container"
	@echo "  lint           Run backend ruff + frontend typecheck"
	@echo "  format         Format backend code"
	@echo ""
	@echo "Database:"
	@echo "  db-migrate     Run Alembic migrations"
	@echo "  db-downgrade   Downgrade one migration"
	@echo "  db-make-migration  Create a new migration (MSG=description)"
	@echo ""
	@echo "Frontend:"
	@echo "  frontend-install   Install frontend dependencies"
	@echo "  frontend-dev       Run frontend dev server (local)"
	@echo "  frontend-build     Build frontend for production"
	@echo ""
	@echo "Cleanup:"
	@echo "  clean          Remove Docker volumes and containers"
	@echo "  clean-all      Remove everything including images"

# ---- Development ----

dev:
	docker compose -f infra/docker-compose.yml -f infra/docker-compose.dev.yml up --build

dev-down:
	docker compose -f infra/docker-compose.yml -f infra/docker-compose.dev.yml down

dev-build:
	docker compose -f infra/docker-compose.yml -f infra/docker-compose.dev.yml build --no-cache

dev-restart:
	docker compose -f infra/docker-compose.yml -f infra/docker-compose.dev.yml restart

up:
	docker compose -f infra/docker-compose.yml up -d

down:
	docker compose -f infra/docker-compose.yml down

# ---- Logs ----

logs:
	docker compose -f infra/docker-compose.yml logs -f

logs-backend:
	docker compose -f infra/docker-compose.yml logs -f backend

logs-frontend:
	docker compose -f infra/docker-compose.yml logs -f frontend

# ---- Shell ----

ps:
	docker compose -f infra/docker-compose.yml ps

shell-backend:
	docker compose -f infra/docker-compose.yml exec backend /bin/bash

shell-db:
	docker compose -f infra/docker-compose.yml exec postgres /bin/bash

db-connect:
	docker compose -f infra/docker-compose.yml exec postgres psql -U ggip_user -d ggip

# ---- Testing ----

# 容器内跑后端测试（需要先 make up）
test:
	docker compose -f infra/docker-compose.yml exec backend pytest -v

# 本地全量门禁：不依赖 Docker，Windows/macOS/Linux 均可直接执行。
# PostGIS 集成测试默认跳过，设置 GGIP_TEST_DATABASE_URL 后才会运行。
check: check-backend check-frontend

check-backend:
	cd backend && python -m ruff check .
	cd backend && python -m pytest -q

check-frontend:
	cd frontend && npm run typecheck
	cd frontend && npm test
	cd frontend && npm run build
	cd frontend && npm run check:bundle

lint:
	cd backend && python -m ruff check .
	cd frontend && npm run typecheck

format:
	cd backend && python -m ruff format app/

# ---- Database ----

db-migrate:
	docker compose -f infra/docker-compose.yml exec backend alembic upgrade head

db-downgrade:
	docker compose -f infra/docker-compose.yml exec backend alembic downgrade -1

db-make-migration:
	docker compose -f infra/docker-compose.yml exec backend alembic revision --autogenerate -m "$(MSG)"

# ---- Frontend (local development) ----

frontend-install:
	cd frontend && npm install

frontend-dev:
	cd frontend && npm run dev

frontend-build:
	cd frontend && npm run build

# ---- Cleanup ----

clean:
	docker compose -f infra/docker-compose.yml down --remove-orphans

# Destructive: remove local database/Redis volumes explicitly.
destroy-data:
	docker compose -f infra/docker-compose.yml down -v --remove-orphans

clean-all:
	docker compose -f infra/docker-compose.yml down --rmi all --remove-orphans
