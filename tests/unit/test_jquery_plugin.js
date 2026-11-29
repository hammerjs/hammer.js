(function() {
    var el, el2, hammer, hammer2;
    var jQueryPluginPath = '../../node_modules/jquery-hammerjs/jquery.hammer.js';

    QUnit.module('jQuery plugin', {
        beforeEach: function() {
            el = utils.createHitArea();
            el2 = utils.createHitArea();
        },
        afterEach: function() {
            if (hammer) {
                hammer.destroy();
                hammer = null;
            }
            if (hammer2) {
                hammer2.destroy();
                hammer2 = null;
            }
        }
    });

    QUnit.test('trigger pan with jQuery plugin and standalone Hammer after plugin load', function(assert) {
        var done = assert.async();
        assert.expect(3);

        var expectedPan = {
            pan: true,
            panstart: true,
            panmove: true,
            panright: true,
            panend: true
        };

        $.getScript(jQueryPluginPath, function() {
            var jqEvents = {};
            jQuery(el).hammer();
            hammer = jQuery(el).data('hammer');
            jQuery(el).bind('panstart pan panmove panright panend', function(ev) {
                if (ev.gesture) {
                    jqEvents[ev.type] = true;
                }
            });

            Simulator.gestures.pan(el, {duration: 60, deltaX: 50, deltaY: 0}, function() {
                assert.deepEqual(jqEvents, expectedPan, 'jQuery plugin triggers pan events with gesture payload');
                assert.ok(hammer instanceof Hammer.Manager, 'data attribute refers to the Hammer.Manager instance');

                // Standalone Hammer continues working after jquery.hammer.js is loaded
                var plainEvents = {};
                hammer2 = Hammer(el2);
                hammer2.on('panstart pan panmove panright panend', function(ev) {
                    plainEvents[ev.type] = true;
                });
                Simulator.gestures.pan(el2, {duration: 60, deltaX: 50, deltaY: 0}, function() {
                    assert.deepEqual(plainEvents, expectedPan, 'standalone Hammer still triggers pan after jQuery plugin load');
                    done();
                });
            });
        });
    });
})();
