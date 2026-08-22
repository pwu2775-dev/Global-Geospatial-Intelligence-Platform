.PHONY: help dev up down build logs shell ps test clean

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
	@echo "  test           Run backend tests"
	@echo "  lint           Run linter"
	@echo "  format         Format code"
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

test:
	docker compose -f infra/docker-compose.yml exec backend pytest -v

lint:
	cd backend && ruff check app/
	cd frontend && npx eslint src/

format:
	cd backend && ruff format app/
	cd frontend && npx prettier --write src/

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
