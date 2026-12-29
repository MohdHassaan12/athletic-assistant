# Athletic Assistant XR
#
#   make            build the C app
#   make run        build and start the C app
#   make xr         build with the XR_ENABLED flag (stubs only, no headset support)
#   make install    install the dashboard's dependencies
#   make dashboard  start the web dashboard on http://localhost:3000
#   make test       build the C app and run the dashboard unit tests
#   make clean      remove compiled files (your logs are kept)
#
# Run these from the project root: the C app and the dashboard share logs/.

CFLAGS  ?= -Wall -Wextra
FLAGS    = -std=c11 -Icore/include $(DEFS)
LDLIBS   = -lm

TARGET   = bin/athletic_assistant_xr
SRCS     = $(wildcard core/src/*.c)
HEADERS  = $(wildcard core/include/*.h)

.PHONY: all xr run install dashboard test clean

all: $(TARGET)

xr:
	$(MAKE) -B all DEFS=-DXR_ENABLED
	@echo "  Built with XR_ENABLED. Stub calls are traced in logs/xr_telemetry.log"

$(TARGET): $(SRCS) $(HEADERS)
	@mkdir -p bin logs
	$(CC) $(FLAGS) $(CFLAGS) $(SRCS) $(LDLIBS) -o $@
	@echo "  Build successful: $@ (start it with: make run)"

run: all
	@mkdir -p logs
	./$(TARGET)

install:
	cd dashboard && npm install

dashboard:
	cd dashboard && npm run dev

test: all
	cd dashboard && npm test

clean:
	rm -rf bin
