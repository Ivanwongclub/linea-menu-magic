"""Exercise deployment failure paths without touching a live Docker daemon."""
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import Mock, call, patch

from release import Site


class ReleaseTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.site = s = Site.__new__(Site)
        s.state = Path(tmp.name)
        s.pending = s.state/'pending.json'
        s.last = s.state/'previous.json'
        s.baseline = 'existing'
        s.migrations = 'SELECT 1;'
        s.name = 'test'
        self.old = dict(web='old-web', worker='old-worker')
        self.new = dict(web='new-web', worker='new-worker')
        s.current = Mock(return_value=self.old)
        s.build = Mock(return_value=self.new)
        s.sql = Mock(return_value='0')
        s.inventory = Mock(return_value='same')
        s.check, s.activate, s.snapshot, s.verify = Mock(), Mock(), Mock(), Mock()
        runner = patch('release.run')
        runner.start()
        self.addCleanup(runner.stop)

    def test_failure_restores_images(self):
        s = self.site
        s.verify.side_effect = [RuntimeError('unhealthy'), None]
        with self.assertRaisesRegex(RuntimeError, 'unhealthy'):
            s.execute('deploy')
        self.assertEqual(s.activate.call_args_list, [call(self.new), call(self.old)])
        s.verify.assert_called_with(self.old)
        self.assertFalse(s.pending.exists())

    def test_failed_recovery_can_be_resumed(self):
        s = self.site
        s.activate.side_effect = [RuntimeError(), RuntimeError(), None]
        with self.assertRaises(RuntimeError):
            s.execute('deploy')
        self.assertEqual(json.loads(s.pending.read_text()), self.old)
        with self.assertRaisesRegex(RuntimeError, 'Interrupted'):
            s.execute('deploy')
        s.execute('rollback')
        s.verify.assert_called_once_with(self.old)
        self.assertFalse(s.pending.exists())

    def test_manual_rollback(self):
        s = self.site
        s.execute('deploy')
        self.assertTrue(s.last.exists())
        s.execute('rollback')
        self.assertFalse(s.last.exists())
        s.activate.assert_called_with(self.old)

    def test_busy_queue(self):
        s = self.site
        s.sql.return_value = '1'
        with self.assertRaisesRegex(RuntimeError, 'Queue busy'):
            s.execute('deploy')
        s.activate.assert_not_called()

    def test_changed_designs(self):
        s = self.site
        s.inventory.side_effect = ['before','after']
        with self.assertRaisesRegex(RuntimeError, 'Inventory changed'):
            s.execute('deploy')
        s.activate.assert_not_called()

class CatalogueReleaseTests(unittest.TestCase):
    def test_ordered_catalogue_ledger(self):
        from migration import plan, CATALOGUE
        self.assertEqual(len(CATALOGUE),17)
        for mode in ('existing','pre-artwork'):
            sql = plan(mode)
            offsets = [sql.index("WHERE name='"+name+"'") for name in CATALOGUE]
            self.assertEqual(offsets, sorted(offsets))
            self.assertIn('Missing RLS: design_proofs', sql)
            self.assertNotIn('insert into public.catalogue_models select', sql)

    def test_mixed_owner_policy_ddl_only(self):
        from migration import plan
        import re
        sql = plan('existing')
        policies = re.findall(r'RESET ROLE;\n(create policy [^;]+;)\nSET LOCAL ROLE postgres;',sql)
        self.assertEqual(len(policies),10)
        self.assertTrue(all(' on storage.objects ' in p or ' on public.artwork_processing ' in p for p in policies))
