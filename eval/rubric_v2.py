"""Independent human ratings, never mixed with legacy judge scores."""
WEIGHTS = dict(accuracy=25, evidence=20, feasibility=15, consistency=15,
               specificity=10, risks=10, actionability=5)


def score(ratings):
    if ratings.keys() != WEIGHTS.keys() or any(type(v) is not int or not 1 <= v <= 5 for v in ratings.values()):
        raise ValueError("Expected seven integer ratings from 1 to 5")
    return sum(ratings[k] * weight for k, weight in WEIGHTS.items()) / 100
