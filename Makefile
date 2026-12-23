# Holdline, public part. Run `make` for the list of commands.
# Works with the GNU Make 3.81 that ships with macOS.
SHELL := /bin/bash
.DEFAULT_GOAL := help

BOARD  ?= heltec-wireless-paper
BOARDS := heltec-wireless-paper heltec-vision-master-e213 heltec-vision-master-e290 lilygo-t5-s3-epaper diy-s3-eink
PORT   ?=
PYTHON ?= $(shell command -v python3.12 || command -v python3.13 || command -v python3.14 || command -v python3)

HOUSEHOLD := firmware/household
VENV      := $(CURDIR)/build/venv-pio
PIO_HOME  := $(if $(PLATFORMIO_CORE_DIR),$(PLATFORMIO_CORE_DIR),$(HOME)/.platformio)
ESPTOOL   := $(PIO_HOME)/penv/bin/esptool
IMAGE     := build/out/$(BOARD)/firmware.factory.bin

.PHONY: help doctor setup test sim firmware firmware-all flash monitor ports site clean check-board check-port

help: ## Show this list
	@echo "Holdline (public)"; echo
	@awk -F':.*## ' '/^[a-z-]+:.*## /{printf "  make %-14s %s\n", $$1, $$2}' $(MAKEFILE_LIST)
	@echo; echo "  BOARD=$(BOARD)   (one of: $(BOARDS))"
	@echo "  PORT=/dev/cu.usbmodemXXXX   (see: make ports)"
	@if [ -f authority/Makefile ]; then echo; echo "  make authority-<command>   run a command in authority/, e.g. make authority-test"; fi

doctor: ## Check that the needed tools are installed
	@ok=1; for t in git node npm cmake c++; do \
	  if command -v $$t >/dev/null; then echo "  ok       $$t"; else echo "  MISSING  $$t"; ok=0; fi; done; \
	if [ -n "$(PYTHON)" ]; then echo "  ok       $(PYTHON)"; else echo "  MISSING  python3"; ok=0; fi; \
	[ $$ok = 1 ] || { echo "macOS: xcode-select --install; brew install node cmake python@3.12"; exit 1; }

# ---- setup (each step runs only when its inputs change)
build/.npm: package-lock.json
	npm ci --ignore-scripts --no-audit --no-fund
	@mkdir -p build && touch $@
build/.deps: $(HOUSEHOLD)/UPSTREAM $(HOUSEHOLD)/fetch-deps.sh
	$(HOUSEHOLD)/fetch-deps.sh build/deps
	@touch $@
build/.pio: $(HOUSEHOLD)/requirements-build.txt $(HOUSEHOLD)/constraints-build.txt
	@mkdir -p build
	"$(PYTHON)" -m venv "$(VENV)"
	PIP_CONSTRAINT=$(HOUSEHOLD)/constraints-build.txt "$(VENV)/bin/pip" install -q -r $(HOUSEHOLD)/requirements-build.txt
	@touch $@

setup: doctor build/.npm build/.deps build/.pio ## Install everything into build/ and node_modules/

# ---- without hardware
test: build/.npm build/.deps ## Run all tests on this computer (no board needed)
	node tools/hl-vectors.mjs --check
	cmake -S $(HOUSEHOLD)/core -B build/core -DHL_DEPS="$(CURDIR)/build/deps" >/dev/null
	cmake --build build/core -j 8
	ctest --test-dir build/core --output-on-failure

sim: build/.deps ## Run a simulated unit; type commands such as: state
	@cmake -S $(HOUSEHOLD)/core -B build/core -DHL_DEPS="$(CURDIR)/build/deps" >/dev/null
	@cmake --build build/core --target hl_unit_sim -j 8 >/dev/null
	@echo "Simulated unit. Try: state, show, questions. Ctrl-D ends." >&2
	@build/core/hl_unit_sim firmware/protocol/test-vectors/vectors.txt

site: ## Serve the website at http://localhost:8080
	npm run serve

# ---- firmware
check-board:
	@case " $(BOARDS) " in *" $(BOARD) "*) ;; *) echo "unknown BOARD=$(BOARD); one of: $(BOARDS)"; exit 1;; esac
check-port:
	@[ -n "$(PORT)" ] || { echo "set PORT=..., for example PORT=/dev/cu.usbmodem1101 (see: make ports)"; exit 1; }

firmware: check-board build/.pio ## Build the firmware for BOARD (first time: 5-15 min, several GB)
	PATH="$(VENV)/bin:$$PATH" $(HOUSEHOLD)/build.sh $(BOARD)

firmware-all: build/.pio ## Build the firmware for every board, one after another
	@for b in $(BOARDS); do $(MAKE) firmware BOARD=$$b || exit 1; done

ports: ## List serial ports
	@ls /dev/cu.usb* /dev/ttyACM* /dev/ttyUSB* 2>/dev/null || echo "no USB serial device found"

flash: check-board check-port ## Write the built firmware to a board (BOARD, PORT)
	@[ -f "$(IMAGE)" ] || { echo "$(IMAGE) not found; run: make firmware BOARD=$(BOARD)"; exit 1; }
	"$(ESPTOOL)" --chip esp32s3 --port "$(PORT)" write_flash 0x0 "$(IMAGE)"

monitor: check-port build/.pio ## Show the serial log of a board (PORT)
	"$(VENV)/bin/pio" device monitor --port "$(PORT)" --baud 115200

clean: ## Delete build/ (downloads and built firmware)
	rm -rf build

# ---- private part, when it is checked out in authority/
authority-%:
	@[ -f authority/Makefile ] || { echo "authority/ is not checked out here"; exit 1; }
	@$(MAKE) -C authority $*
