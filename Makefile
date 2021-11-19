.PHONY: install build server dev seed test typecheck clean

install:
	npm install --no-package-lock

typecheck:
	npm run typecheck

test:
	npm test

build:
	npm run build

seed:
	npm run seed

server:
	npm run server

dev:
	npm run dev

clean:
	rm -rf dist dist-test .next switchboard.sqlite
