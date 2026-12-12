"""Small, dependency-free checks for the declarative mode match schema."""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.dirname(__file__))))
import mod_modes


def main():
    value = mod_modes._match({'games_to_win': 2, 'max_games': 3, 'side_deck': 10}, 'test')
    assert value == {
        'games_to_win': 2,
        'max_games': 3,
        'side_deck': 10,
        'reset_lp_between_games': True,
        'shop_between_games': True,
    }
    try:
        mod_modes._match({'side_deck': 16}, 'test')
    except ValueError:
        pass
    else:
        raise AssertionError('side_deck > 15 should be rejected')
    try:
        mod_modes._match({'games_to_win': 3, 'max_games': 2}, 'test')
    except ValueError:
        pass
    else:
        raise AssertionError('max_games below games_to_win should be rejected')
    print('ok')


if __name__ == '__main__':
    main()
