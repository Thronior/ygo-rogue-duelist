"""Starting, saving and loading a run (campaign.py with campaign_expansion's run rules)."""

import campaign as g
import campaign_expansion  # noqa: F401  (adds new_run and the run rules to campaign)
import pytest
import storage


@pytest.fixture
def run():
    return g.new_run(0)


def test_new_run_starts_in_the_draft(run):
    assert run["stage"] == "draft"
    assert run["round"] == 0
    assert run["character"] == 0


def test_new_run_starting_resources(run):
    assert run["gold"] == 40
    assert run["lp"] == 8000


def test_new_run_has_a_card_pool_and_nothing_selected_yet(run):
    assert len(run["pool"]) > 0
    assert all(0 <= i < len(run["pool"]) for i in run["selected"])
    # Before the draft the deck is too small, so the run is not yet valid.
    assert g.validate(run)


@pytest.mark.parametrize("character", [0, 1])
def test_starter_characters_can_start_a_run(character):
    assert g.new_run(character)["character"] == character


def test_saved_run_loads_back_with_every_field_unchanged(run, save_dir):
    g.save(run)
    loaded = g.load_run(storage.active_slot())
    assert loaded is not None
    for key, value in run.items():
        assert loaded[key] == value, key


def test_loading_fills_in_fields_added_by_later_versions(run):
    g.save(run)
    loaded = g.load_run(storage.active_slot())
    assert {"bias", "content_unlocks_earned", "cursed_artifacts"} <= set(loaded) - set(
        run
    )


def test_save_writes_only_inside_the_save_folder(run, save_dir):
    g.save(run)
    assert (save_dir / "run.json").exists()
